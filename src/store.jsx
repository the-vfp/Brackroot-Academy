import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import * as nudgeApi from './nudges.js';
import * as nativeApi from './native.js';
import { db, initializeState, initializeHabits, dedupeHabits, initializeCategories, initializeCharacters, initializeTimeCategories, reconcileCharactersFromEvents, resolveCompletedWeeks, migrateFromLocalStorage, getWeekStart, getMonthStart, getHabitDayFor, localDateString, addDaysToDate, exportAllData, importAllData, resetAllData } from './db.js';
import { CHARACTER_DEFS, RP_THRESHOLDS, MAX_LEVEL, getTitle } from './data/characters.js';
import { INTERACTION_TIERS, drawLine, isTierUnlocked } from './data/interactions.js';
import { EVENTS, getEvent } from './data/events.js';
import { CHALLENGES, getChallenge, getChallengesForCharacter } from './data/challenges.js';
import { evaluateGoal } from './data/challengeGoals.js';
import { getHeartEvent } from './data/heartEvents/index.js';

const StoreContext = createContext(null);

// StrictMode double-invokes the mount effect in dev; share one boot promise so
// the one-time seed/migration sequence runs exactly once instead of racing
// itself (which is what double-seeded the default habits in the first place).
let bootPromise = null;

const EXPENSE_STARDUST = 10;
const MEAL_STARDUST_BY_SOURCE = {
  home_cooked: 25,
  prepped: 18,
  dining_out: 12,
  delivery: 8,
};
const MEAL_STARDUST_FALLBACK = 15;
const FULL_DAY_BONUS = 20;
const WEEKLY_STREAK_BONUS = 50;

// Habits + tasks earn the same Stardust at the same difficulty tier. Default
// is Medium (10) to preserve the pre-difficulty earning rate.
export const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard'];
const STARDUST_BY_DIFFICULTY = { easy: 5, medium: 10, hard: 20 };

export function stardustForDifficulty(difficulty) {
  return STARDUST_BY_DIFFICULTY[difficulty] ?? STARDUST_BY_DIFFICULTY.medium;
}

// Stardust a task is worth, accounting for its tag's reward toggle. A tag with
// reward:false zeroes the payout — the task keeps its difficulty purely as an
// energy label for sorting. Pass the resolved tag (or null/undefined).
export function stardustForTask(task, tag) {
  if (tag && tag.reward === false) return 0;
  return stardustForDifficulty(task?.difficulty);
}

export function stardustForMealSource(source) {
  return MEAL_STARDUST_BY_SOURCE[source] ?? MEAL_STARDUST_FALLBACK;
}

export function StoreProvider({ children }) {
  const [appState, setAppState] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [habits, setHabits] = useState([]);
  const [habitLogs, setHabitLogs] = useState([]);
  const [meals, setMeals] = useState([]);
  const [categories, setCategories] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [characters, setCharacters] = useState([]);
  const [interactions, setInteractions] = useState([]);
  const [events, setEvents] = useState([]);
  const [heartEvents, setHeartEvents] = useState([]);
  const [timeCategories, setTimeCategories] = useState([]);
  const [timeLogs, setTimeLogs] = useState([]);
  const [weeklyResolutions, setWeeklyResolutions] = useState([]);
  const [tags, setTags] = useState([]);
  const [challengeRuns, setChallengeRuns] = useState([]);
  const [loading, setLoading] = useState(true);

  // Load state from IndexedDB
  const loadAllBase = useCallback(async () => {
    const state = await db.state.get('app');
    const allExpenses = await db.expenses.orderBy('timestamp').reverse().toArray();
    const allHabits = await db.habits.toArray();
    allHabits.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const allHabitLogs = await db.habitLogs.toArray();
    const allMeals = await db.meals.orderBy('timestamp').reverse().toArray();
    const allCategories = await db.categories.toArray();
    allCategories.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const allTasks = await db.tasks.orderBy('timestamp').reverse().toArray();
    const allCharacters = await db.characters.toArray();
    const allInteractions = await db.interactions.orderBy('timestamp').reverse().toArray();
    const allEvents = await db.events.toArray();
    const allHeartEvents = await db.heartEvents.orderBy('timestamp').reverse().toArray();
    const allTimeCategories = await db.timeCategories.toArray();
    allTimeCategories.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const allTimeLogs = await db.timeLogs.orderBy('timestamp').reverse().toArray();
    const allWeeklyResolutions = await db.weeklyResolutions.orderBy('weekStart').reverse().toArray();
    const allTags = await db.tags.toArray();
    allTags.sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0));
    const allChallengeRuns = await db.challenges.toArray();
    setAppState(state);
    setExpenses(allExpenses);
    setHabits(allHabits);
    setHabitLogs(allHabitLogs);
    setMeals(allMeals);
    setCategories(allCategories);
    setTasks(allTasks);
    setCharacters(allCharacters);
    setInteractions(allInteractions);
    setEvents(allEvents);
    setHeartEvents(allHeartEvents);
    setTimeCategories(allTimeCategories);
    setTimeLogs(allTimeLogs);
    setWeeklyResolutions(allWeeklyResolutions);
    setTags(allTags);
    setChallengeRuns(allChallengeRuns);
  }, []);

  // Data is local-first (Dexie/IndexedDB). No cloud sync — JSON export/import
  // in Settings is the backup path.
  const loadAll = loadAllBase;

  // Initialize on mount
  useEffect(() => {
    // The seed/migration steps must run exactly once (see bootPromise); loading
    // the data into state and clearing the spinner happen on every mount.
    async function boot() {
      await migrateFromLocalStorage();
      await initializeState();
      await initializeHabits();
      await dedupeHabits();
      await initializeCategories();
      await initializeTimeCategories();
      await initializeCharacters();
      await reconcileCharactersFromEvents();
      await rolloverIfNeeded();
      await resolveCompletedWeeks();
    }
    bootPromise = bootPromise || boot();
    bootPromise.then(loadAllBase).then(() => setLoading(false));
  }, [loadAllBase]);

  // Re-check rollover whenever the tab regains focus/visibility — catches the
  // case where the app stays open across the configured rollover hour.
  useEffect(() => {
    if (loading) return;
    function recheck() {
      rolloverIfNeeded()
        .then(resolveCompletedWeeks)
        .then(loadAllBase);
    }
    window.addEventListener('focus', recheck);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) recheck(); });
    return () => {
      window.removeEventListener('focus', recheck);
    };
  }, [loading, loadAllBase]);

  // ====== NUDGES (push reminders; see src/nudges.js + api/) ======
  const [openNudges, setOpenNudges] = useState([]);
  const [nudgeLog, setNudgeLog] = useState([]);
  // 'off' | 'syncing' | 'ok' | 'error' | 'blocked'
  const [nudgeStatus, setNudgeStatus] = useState('off');
  const nudgesEnabled = !!appState?.nudgesEnabled;
  // In the Android app the phone fires the nudges itself (native.js); in a
  // browser they come from the nudge server as web push.
  const native = nativeApi.isNative;
  const nudgesAvailable = native || (nudgeApi.nudgesConfigured && nudgeApi.pushSupported);
  const lastScheduleHash = useRef(null);
  // Latest data for effects that shouldn't re-run on every render.
  const fileWidgetTapsRef = useRef(null);
  const nudgeDataRef = useRef({ appState, tasks, habits });
  nudgeDataRef.current = { appState, tasks, habits };

  // 'ok' unless the browser has notifications blocked, or the server has no
  // live push subscription for this device (the push service said it was
  // dead, or the browser revoked permission) — both the user needs to see.
  const settledStatus = (s) => {
    if (native) return s && s.permission === 'denied' ? 'blocked' : 'ok';
    if (nudgeApi.pushSupported && Notification.permission === 'denied') return 'blocked';
    if (s && s.subscribed === false) return 'disconnected';
    return 'ok';
  };

  const applyNudgeState = useCallback((s) => {
    const open = s?.open || [];
    setOpenNudges(open);
    if (s?.log) setNudgeLog(s.log);
    nudgeApi.setBadge(open.length);
  }, []);

  const refreshNudges = useCallback(async () => {
    if (!nudgesAvailable || !nudgesEnabled) return;
    try {
      const s = native ? await nativeApi.reminderState() : await nudgeApi.fetchState();
      applyNudgeState(s);
      setNudgeStatus(settledStatus(s));
    } catch {
      setNudgeStatus('error');
    }
  }, [nudgesAvailable, nudgesEnabled, applyNudgeState]);

  // Push the current schedule (and optionally the subscription) to the server.
  const syncNudges = useCallback(async ({ subscription } = {}) => {
    const { appState: st, tasks: ts, habits: hs } = nudgeDataRef.current;
    const schedule = nudgeApi.buildSchedule({ appState: st, tasks: ts, habits: hs });
    setNudgeStatus('syncing');
    try {
      const res = native
        ? await nativeApi.setReminders(true, schedule)
        : await nudgeApi.syncToServer({ schedule, subscription });
      lastScheduleHash.current = nudgeApi.scheduleHash(schedule);
      applyNudgeState(res);
      setNudgeStatus(settledStatus(res));
      return res;
    } catch (err) {
      setNudgeStatus('error');
      throw err;
    }
  }, [applyNudgeState]);

  // On open (and when nudges get switched on): heal the push subscription if
  // the browser dropped it, re-send it with the schedule, then pull the open
  // nudges. Also re-pull whenever the app comes back to the foreground.
  useEffect(() => {
    if (loading || !nudgesAvailable || !nudgesEnabled) return;
    let cancelled = false;
    (async () => {
      if (native) { try { await syncNudges(); } catch { /* status already set */ } return; }
      let subscription;
      try {
        if (Notification.permission === 'granted') {
          subscription = (await nudgeApi.currentSubscription()) || (await nudgeApi.subscribePush());
        }
      } catch { /* keep going with the schedule only */ }
      if (cancelled) return;
      let res;
      try { res = await syncNudges({ subscription }); } catch { /* status already set */ }
      // The server still has no live subscription although we sent one: the
      // browser is holding a dead endpoint. Swap it for a fresh one.
      if (!cancelled && res && !res.subscribed && Notification.permission === 'granted') {
        try { await syncNudges({ subscription: await nudgeApi.subscribePush({ fresh: true }) }); } catch { /* shown as disconnected */ }
      }
    })();
    const onVisible = () => { if (!document.hidden) refreshNudges(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', refreshNudges);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', refreshNudges);
    };
  }, [loading, nudgesAvailable, nudgesEnabled, syncNudges, refreshNudges]);

  // Mirror schedule changes (new reminder, task completed, time changed…) to
  // the server, debounced, only when the derived schedule actually differs.
  useEffect(() => {
    if (loading || !nudgesAvailable || !nudgesEnabled) return;
    const schedule = nudgeApi.buildSchedule({ appState, tasks, habits });
    const hash = nudgeApi.scheduleHash(schedule);
    if (lastScheduleHash.current === null || hash === lastScheduleHash.current) return;
    const id = setTimeout(() => { syncNudges().catch(() => {}); }, 1200);
    return () => clearTimeout(id);
  }, [loading, nudgesAvailable, nudgesEnabled, appState, tasks, habits, syncNudges]);

  // Also used to reconnect: always takes a fresh subscription, since the old
  // one may be the dead endpoint the server dropped.
  const enableNudges = useCallback(async () => {
    if (native) {
      // The daily-log time shows 10:00 by default; make that real the first time.
      const st0 = await db.state.get('app');
      if (!st0?.nudgeDailyTime) await db.state.update('app', { nudgeDailyTime: '10:00' });
      const st = { ...(nudgeDataRef.current.appState || {}), nudgeDailyTime: st0?.nudgeDailyTime || '10:00' };
      const schedule = nudgeApi.buildSchedule({ appState: st, habits: nudgeDataRef.current.habits });
      const res = await nativeApi.setReminders(true, schedule, true); // asks for permission; throws a readable reason
      lastScheduleHash.current = nudgeApi.scheduleHash(schedule);
      applyNudgeState(res);
      setNudgeStatus(settledStatus(res));
      await db.state.update('app', { nudgesEnabled: true });
      await loadAll();
      return;
    }
    const subscription = await nudgeApi.subscribePush({ fresh: true }); // throws a readable reason
    // Reach the server first; only then record "on", so a failed switch-on
    // doesn't leave the setting stuck at On with nothing behind it.
    await syncNudges({ subscription });
    await db.state.update('app', { nudgesEnabled: true });
    await loadAll();
  }, [syncNudges, loadAll]);

  const disableNudges = useCallback(async () => {
    if (native) {
      try { await nativeApi.setReminders(false, []); } catch { /* best-effort */ }
      await db.state.update('app', { nudgesEnabled: false });
      lastScheduleHash.current = null;
      setOpenNudges([]);
      setNudgeStatus('off');
      await loadAll();
      return;
    }
    try { await nudgeApi.syncToServer({ schedule: [], subscription: null }); } catch { /* best-effort */ }
    try { await nudgeApi.unsubscribePush(); } catch { /* best-effort */ }
    await db.state.update('app', { nudgesEnabled: false });
    lastScheduleHash.current = null;
    setOpenNudges([]);
    nudgeApi.setBadge(0);
    setNudgeStatus('off');
    await loadAll();
  }, [loadAll]);

  const setNudgeDailyTime = useCallback(async (hhmm) => {
    if (!/^\d{2}:\d{2}$/.test(hhmm || '')) return;
    await db.state.update('app', { nudgeDailyTime: hhmm });
    await loadAll();
  }, [loadAll]);

  // 'did' | 'later' | 'skip' | 'opened'
  const answerNudge = useCallback(async (nudgeId, answer) => {
    if (answer === 'did' || answer === 'skip') {
      setOpenNudges(list => list.filter(n => n.nudgeId !== nudgeId));
    }
    try {
      const res = native ? await nativeApi.answerReminder(nudgeId, answer) : await nudgeApi.answerNudge(nudgeId, answer);
      applyNudgeState(res);
      // "Did it" on a habit nudge keeps the habit on the phone's side; file it.
      if (native && answer === 'did' && fileWidgetTapsRef.current) fileWidgetTapsRef.current();
    } catch {
      setNudgeStatus('error');
      refreshNudges();
    }
  }, [applyNudgeState, refreshNudges]);

  const sendTestNudge = useCallback(async () => {
    const res = native ? await nativeApi.testReminder() : await nudgeApi.sendTestNudge();
    applyNudgeState(res);
    return res;
  }, [applyNudgeState]);

  // Get expenses for the current week
  const getWeekExpenses = useCallback(() => {
    if (!appState) return [];
    return expenses.filter(e => e.date >= appState.weekStart);
  }, [expenses, appState]);

  // Get spending per category for current week
  const getWeekSpentByCategory = useCallback(() => {
    const spent = {};
    categories.forEach(c => { spent[c.id] = 0; });
    getWeekExpenses().forEach(e => {
      spent[e.category] = (spent[e.category] || 0) + e.amount;
    });
    return spent;
  }, [getWeekExpenses, categories]);

  // Get expenses for the current calendar month
  const getMonthExpenses = useCallback(() => {
    const monthStart = getMonthStart();
    return expenses.filter(e => e.date >= monthStart);
  }, [expenses]);

  // Get spending per category for current month
  const getMonthSpentByCategory = useCallback(() => {
    const spent = {};
    categories.forEach(c => { spent[c.id] = 0; });
    getMonthExpenses().forEach(e => {
      spent[e.category] = (spent[e.category] || 0) + e.amount;
    });
    return spent;
  }, [getMonthExpenses, categories]);

  // Stardust earned for an expense: flat 10, regardless of amount. Tying
  // earning to the dollar value broke the relationship economy — a single
  // $500 expense would nearly level a character.
  const calculateStardust = useCallback(() => {
    return EXPENSE_STARDUST;
  }, []);

  // Award stardust to the unified pool.
  const awardStardust = useCallback(async (amount) => {
    const state = await db.state.get('app');
    await db.state.update('app', {
      stardust: (state.stardust || 0) + amount,
      totalStardustEarned: (state.totalStardustEarned || 0) + amount
    });
  }, []);

  // Log an expense
  const logExpense = useCallback(async (amount, categoryId, note, customDate) => {
    const stardust = calculateStardust();
    const expense = {
      amount: Math.round(amount * 100) / 100,
      category: categoryId,
      note: note,
      date: customDate || localDateString(),
      timestamp: Date.now(),
      stardustEarned: stardust
    };

    await db.expenses.add(expense);
    await awardStardust(stardust);

    // Full Day bonus (habits + expenses logged the same day).
    const today = localDateString();
    const todayHabitLogs = habitLogs.filter(l => l.date === today);
    let fullDayBonus = false;
    if (todayHabitLogs.length > 0) {
      const state = await db.state.get('app');
      const fullDayDates = state.fullDayDates || [];
      if (!fullDayDates.includes(today)) {
        await awardStardust(FULL_DAY_BONUS);
        await db.state.update('app', { fullDayDates: [...fullDayDates, today] });
        fullDayBonus = true;
      }
    }

    await loadAll();
    return { stardust, fullDayBonus };
  }, [calculateStardust, awardStardust, loadAll, habitLogs]);

  // ====== HABIT DAY (user-controlled "today") ======

  const getHabitDay = useCallback(() => {
    return appState?.habitDay || getHabitDayFor(appState?.dayRolloverHour ?? 0);
  }, [appState]);

  // Roll the day over: stamp new habitDay + dayBoundary, sweep completed
  // one-off tasks, and re-arm any recurring tasks whose pattern includes the
  // new day. Filter-based update/delete because Dexie doesn't index booleans
  // cleanly.
  async function rolloverTo(newDay) {
    await db.state.update('app', {
      habitDay: newDay,
      dayBoundary: Date.now()
    });
    // Sweep completed one-off tasks (recurring tasks survive — they get re-armed)
    await db.tasks.filter(t => t.completed === true && !t.recurrence).delete();
    // Re-arm recurring tasks whose weekly pattern includes today's day-of-week
    const dow = new Date(newDay + 'T12:00:00').getDay();
    await db.tasks
      .filter(t =>
        t.completed === true &&
        t.recurrence?.type === 'weekly' &&
        Array.isArray(t.recurrence.days) &&
        t.recurrence.days.includes(dow)
      )
      .modify({ completed: false, completedAt: null });
  }

  // Check whether the configured rollover hour has passed since habitDay was
  // stamped, and roll if so. Runs on mount + window focus.
  async function rolloverIfNeeded() {
    const state = await db.state.get('app');
    if (!state) return;
    const hour = state.dayRolloverHour ?? 0;
    const currentDay = getHabitDayFor(hour);
    if (state.habitDay !== currentDay) {
      await rolloverTo(currentDay);
    }
  }

  const startNewDay = useCallback(async () => {
    const hour = appState?.dayRolloverHour ?? 0;
    await rolloverTo(getHabitDayFor(hour));
    await loadAll();
  }, [loadAll, appState]);

  const setDayRolloverHour = useCallback(async (hour) => {
    const h = Math.max(0, Math.min(23, Number(hour) || 0));
    await db.state.update('app', { dayRolloverHour: h });
    // Re-evaluate: the new hour may flip the current day immediately.
    await rolloverIfNeeded();
    await loadAll();
  }, [loadAll]);

  // ====== HABIT OPERATIONS ======

  const toggleHabit = useCallback(async (habitId) => {
    const today = getHabitDay();
    const habit = habits.find(h => h.id === habitId);
    const earn = stardustForDifficulty(habit?.difficulty);

    if (!appState?.habitDay) {
      await db.state.update('app', { habitDay: today });
    }
    const isRepeatable = habit?.type === 'repeatable';

    if (!isRepeatable) {
      const existing = await db.habitLogs.where({ date: today, habitId }).first();

      if (existing) {
        // Uncomplete: remove log and deduct stardust
        await db.habitLogs.delete(existing.id);
        const state = await db.state.get('app');
        await db.state.update('app', {
          stardust: Math.max(0, (state.stardust || 0) - earn),
          totalStardustEarned: Math.max(0, (state.totalStardustEarned || 0) - earn)
        });
        await loadAll();
        return { completed: false, stardust: 0 };
      }
    }

    await db.habitLogs.add({
      habitId,
      date: today,
      timestamp: Date.now()
    });

    await awardStardust(earn);

    // Full Day bonus (habits + expenses the same day).
    const todayExpenses = expenses.filter(e => e.date === today);
    let fullDayBonus = false;
    if (todayExpenses.length > 0) {
      const state = await db.state.get('app');
      const fullDayDates = state.fullDayDates || [];
      if (!fullDayDates.includes(today)) {
        await awardStardust(FULL_DAY_BONUS);
        await db.state.update('app', { fullDayDates: [...fullDayDates, today] });
        fullDayBonus = true;
      }
    }

    // Weekly streak bonus (daily habits only, first completion per day).
    let weeklyStreak = false;
    if (habit && !isRepeatable) {
      const weekStart = appState.weekStart;
      const logsThisWeek = habitLogs.filter(l => l.habitId === habitId && l.date >= weekStart);
      if (logsThisWeek.length + 1 >= 7) {
        await awardStardust(WEEKLY_STREAK_BONUS);
        weeklyStreak = true;
      }
    }

    await loadAll();
    return { completed: true, stardust: earn, fullDayBonus, weeklyStreak };
  }, [habits, habitLogs, expenses, appState, awardStardust, loadAll, getHabitDay]);

  const getTodayCompletedHabits = useCallback(() => {
    const today = getHabitDay();
    const boundary = appState?.dayBoundary || 0;
    return habitLogs
      .filter(l => l.date === today && l.timestamp >= boundary)
      .map(l => l.habitId);
  }, [habitLogs, getHabitDay, appState]);

  const getTodayHabitCounts = useCallback(() => {
    const today = getHabitDay();
    const boundary = appState?.dayBoundary || 0;
    const counts = {};
    habitLogs
      .filter(l => l.date === today && l.timestamp >= boundary)
      .forEach(l => {
        counts[l.habitId] = (counts[l.habitId] || 0) + 1;
      });
    return counts;
  }, [habitLogs, getHabitDay, appState]);

  const getHabitStreak = useCallback((habitId) => {
    const logs = habitLogs.filter(l => l.habitId === habitId).map(l => l.date);
    const uniqueDates = [...new Set(logs)].sort().reverse();
    if (uniqueDates.length === 0) return 0;

    const today = localDateString();
    const yd = new Date();
    yd.setDate(yd.getDate() - 1);
    const yesterday = localDateString(yd);

    if (uniqueDates[0] !== today && uniqueDates[0] !== yesterday) return 0;

    let streak = 1;
    for (let i = 1; i < uniqueDates.length; i++) {
      const curr = new Date(uniqueDates[i - 1] + 'T00:00:00');
      const prev = new Date(uniqueDates[i] + 'T00:00:00');
      const diffDays = (curr - prev) / 86400000;
      if (diffDays === 1) {
        streak++;
      } else {
        break;
      }
    }
    return streak;
  }, [habitLogs]);

  // History/stats for a single habit over a trailing window.
  // rangeDays = number of days back (inclusive of today), or null for all-time.
  // Returns a per-day series (oldest -> newest) plus aggregate stats. `count`
  // is taps per day: 0/1 for daily habits, 0..N for repeatable ones.
  const getHabitStats = useCallback((habitId, rangeDays) => {
    const counts = {};
    for (const l of habitLogs) {
      if (l.habitId === habitId) counts[l.date] = (counts[l.date] || 0) + 1;
    }

    const today = getHabitDay();
    let startDate;
    if (rangeDays == null) {
      const logged = Object.keys(counts).sort();
      startDate = logged.length ? logged[0] : today;
    } else {
      startDate = addDaysToDate(today, -(rangeDays - 1));
    }

    const days = [];
    for (let d = startDate; d <= today; d = addDaysToDate(d, 1)) {
      days.push({ date: d, count: counts[d] || 0 });
    }

    const daysTotal = days.length;
    const daysHit = days.filter(x => x.count > 0).length;
    const totalTaps = days.reduce((s, x) => s + x.count, 0);
    const avgPerDay = daysTotal ? totalTaps / daysTotal : 0;
    const maxCount = days.reduce((m, x) => Math.max(m, x.count), 0);

    // Best streak is all-time, not windowed — a personal record worth keeping.
    const allDates = Object.keys(counts).sort();
    let bestStreak = 0, run = 0, prev = null;
    for (const ds of allDates) {
      run = prev && addDaysToDate(prev, 1) === ds ? run + 1 : 1;
      if (run > bestStreak) bestStreak = run;
      prev = ds;
    }

    return { days, daysTotal, daysHit, totalTaps, avgPerDay, maxCount, bestStreak };
  }, [habitLogs, getHabitDay]);

  const addHabit = useCallback(async (name, icon, category, type = 'daily', difficulty = 'medium') => {
    const maxOrder = habits.reduce((max, h) => Math.max(max, h.sortOrder || 0), -1);
    await db.habits.add({ name, icon, category, type, difficulty, sortOrder: maxOrder + 1, active: true, archivedAt: null });
    await loadAll();
  }, [habits, loadAll]);

  const updateHabit = useCallback(async (id, updates) => {
    await db.habits.update(id, updates);
    await loadAll();
  }, [loadAll]);

  // Soft-delete: keep the habit and all its logs (so past days stay truthful in
  // history / Insights), but drop it from the daily checklist. The preferred
  // way to retire a habit — mirrors archiveCategory / archiveTimeCategory.
  const archiveHabit = useCallback(async (id) => {
    await db.habits.update(id, { active: false, archivedAt: Date.now() });
    await loadAll();
  }, [loadAll]);

  const unarchiveHabit = useCallback(async (id) => {
    await db.habits.update(id, { active: true, archivedAt: null });
    await loadAll();
  }, [loadAll]);

  // Hard delete — also nukes every completion log, erasing the habit from past
  // days. Reserved for genuine "I never want to see this again." Use archive to
  // retire a habit while keeping its history.
  const deleteHabit = useCallback(async (id) => {
    await db.habits.delete(id);
    await db.habitLogs.where('habitId').equals(id).delete();
    await loadAll();
  }, [loadAll]);

  // ====== CATEGORY OPERATIONS ======

  const addCategory = useCallback(async (name, icon) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const maxOrder = categories.reduce((max, c) => Math.max(max, c.sortOrder || 0), -1);
    await db.categories.add({
      id: slug,
      name,
      icon,
      kind: 'spend',
      sortOrder: maxOrder + 1,
      active: true,
      archivedAt: null
    });
    await loadAll();
  }, [categories, loadAll]);

  const updateCategory = useCallback(async (id, updates) => {
    await db.categories.update(id, updates);
    await loadAll();
  }, [loadAll]);

  // Soft-delete: archived categories stay attached to past expenses for
  // history but no longer show in the new-expense picker.
  const archiveCategory = useCallback(async (id) => {
    await db.categories.update(id, { active: false, archivedAt: Date.now() });
    await loadAll();
  }, [loadAll]);

  const unarchiveCategory = useCallback(async (id) => {
    await db.categories.update(id, { active: true, archivedAt: null });
    await loadAll();
  }, [loadAll]);

  // Hard delete — also nukes the expenses filed under it. Reserved for
  // genuine "I never want to see this again."
  const deleteCategory = useCallback(async (id) => {
    await db.categories.delete(id);
    await db.expenses.where('category').equals(id).delete();
    await loadAll();
  }, [loadAll]);

  // Delete an expense and deduct the stardust it earned.
  const deleteExpense = useCallback(async (id) => {
    const expense = await db.expenses.get(id);
    if (!expense) return;

    await db.expenses.delete(id);

    const earned = expense.stardustEarned ?? 0;
    const state = await db.state.get('app');
    await db.state.update('app', {
      stardust: Math.max(0, (state.stardust || 0) - earned),
      totalStardustEarned: Math.max(0, (state.totalStardustEarned || 0) - earned)
    });

    await loadAll();
  }, [loadAll]);

  // Delete a meal and deduct the stardust it earned.
  const deleteMeal = useCallback(async (id) => {
    const meal = await db.meals.get(id);
    if (!meal) return;

    await db.meals.delete(id);

    const earned = meal.stardustEarned ?? 0;
    const state = await db.state.get('app');
    await db.state.update('app', {
      stardust: Math.max(0, (state.stardust || 0) - earned),
      totalStardustEarned: Math.max(0, (state.totalStardustEarned || 0) - earned)
    });

    await loadAll();
  }, [loadAll]);

  // ====== TASK OPERATIONS ======

  const addTask = useCallback(async (text, difficulty = 'medium', schedule = null, tagId = null) => {
    // schedule is { dueDate?: 'YYYY-MM-DD', recurrence?: {type:'weekly', days:number[]}, remindAt?: 'HH:MM' }
    // Mutually exclusive — recurrence wins if both set. remindAt is the nudge
    // time on the due day(s); it only means something with a date or days.
    const { dueDate = null, recurrence = null, remindAt = null } = schedule || {};
    await db.tasks.add({
      text,
      difficulty,
      tagId: tagId || null,
      dueDate: recurrence ? null : dueDate,
      recurrence,
      remindAt: (recurrence || dueDate) ? (remindAt || null) : null,
      completed: false,
      timestamp: Date.now(),
      completedAt: null
    });
    await loadAll();
  }, [loadAll]);

  const completeTask = useCallback(async (id) => {
    const task = await db.tasks.get(id);
    if (!task || task.completed) return null;

    // Reward respects the task's tag toggle — a reward:false tag pays nothing.
    const tag = task.tagId ? await db.tags.get(task.tagId) : null;
    const earn = stardustForTask(task, tag);
    await db.tasks.update(id, { completed: true, completedAt: Date.now() });
    if (earn > 0) await awardStardust(earn);
    await loadAll();
    return { stardust: earn };
  }, [awardStardust, loadAll]);

  const uncheckTask = useCallback(async (id) => {
    const task = await db.tasks.get(id);
    if (!task || !task.completed) return null;

    const tag = task.tagId ? await db.tags.get(task.tagId) : null;
    const refund = stardustForTask(task, tag);
    await db.tasks.update(id, { completed: false, completedAt: null });
    const state = await db.state.get('app');
    await db.state.update('app', {
      stardust: Math.max(0, (state.stardust || 0) - refund),
      totalStardustEarned: Math.max(0, (state.totalStardustEarned || 0) - refund)
    });
    await loadAll();
    return { stardust: refund };
  }, [loadAll]);

  const deleteTask = useCallback(async (id) => {
    await db.tasks.delete(id);
    await loadAll();
  }, [loadAll]);

  const updateTask = useCallback(async (id, updates) => {
    await db.tasks.update(id, updates);
    await loadAll();
  }, [loadAll]);

  // ====== TASK TAG OPERATIONS ======

  const addTag = useCallback(async (name, icon, reward = true) => {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    // Guard against a slug that already exists (collision or re-add).
    let id = slug || 'tag';
    const existingIds = new Set(tags.map(t => t.id));
    if (existingIds.has(id)) {
      let n = 2;
      while (existingIds.has(`${id}_${n}`)) n++;
      id = `${id}_${n}`;
    }
    const maxOrder = tags.reduce((max, t) => Math.max(max, t.sortOrder || 0), -1);
    await db.tags.add({ id, name, icon, reward: reward !== false, sortOrder: maxOrder + 1 });
    await loadAll();
    return id;
  }, [tags, loadAll]);

  const updateTag = useCallback(async (id, updates) => {
    await db.tags.update(id, updates);
    await loadAll();
  }, [loadAll]);

  // Hard delete a tag. Tasks filed under it aren't deleted — they're just
  // untagged (tagId cleared), which drops them back into the default view.
  const deleteTag = useCallback(async (id) => {
    await db.tags.delete(id);
    // tagId isn't indexed — filter in memory rather than where('tagId').
    await db.tasks.filter(t => t.tagId === id).modify({ tagId: null });
    await loadAll();
  }, [loadAll]);

  // ====== MEAL OPERATIONS ======

  const logMeal = useCallback(async (description, mealType, source, customDate) => {
    const stardust = stardustForMealSource(source);
    const today = customDate || localDateString();

    const meal = {
      description,
      mealType,
      source,
      date: today,
      timestamp: Date.now(),
      stardustEarned: stardust
    };

    await db.meals.add(meal);
    await awardStardust(stardust);

    // Full Day bonus (expenses + habits + meal all today).
    const todayExpenses = expenses.filter(e => e.date === today);
    const todayHabits = habitLogs.filter(l => l.date === today);
    let fullDayBonus = false;
    if (todayExpenses.length > 0 && todayHabits.length > 0) {
      const state = await db.state.get('app');
      const fullDayDates = state.fullDayDates || [];
      if (!fullDayDates.includes(today)) {
        await awardStardust(FULL_DAY_BONUS);
        await db.state.update('app', { fullDayDates: [...fullDayDates, today] });
        fullDayBonus = true;
      }
    }

    // Weekly meal logging streak (a meal every day this week).
    let weeklyStreak = false;
    const weekStart = appState.weekStart;
    const mealDatesThisWeek = new Set(
      [...meals.filter(m => m.date >= weekStart).map(m => m.date), today]
    );
    if (mealDatesThisWeek.size >= 7) {
      const state = await db.state.get('app');
      const mealStreakWeeks = state.mealStreakWeeks || [];
      if (!mealStreakWeeks.includes(weekStart)) {
        await awardStardust(WEEKLY_STREAK_BONUS);
        await db.state.update('app', { mealStreakWeeks: [...mealStreakWeeks, weekStart] });
        weeklyStreak = true;
      }
    }

    await loadAll();
    return { stardust, fullDayBonus, weeklyStreak };
  }, [expenses, habitLogs, meals, appState, awardStardust, loadAll]);

  // ====== TIME BUDGET OPERATIONS ======

  const addTimeCategory = useCallback(async ({ name, icon, kind, targetHours, floorThreshold }) => {
    const maxOrder = timeCategories.reduce((max, c) => Math.max(max, c.sortOrder || 0), -1);
    await db.timeCategories.add({
      name,
      icon,
      kind,
      targetHours: Number(targetHours) || 0,
      floorThreshold: kind === 'floor' ? (Number(floorThreshold) || 0) : null,
      sortOrder: maxOrder + 1,
      active: true,
      archivedAt: null
    });
    await loadAll();
  }, [timeCategories, loadAll]);

  const updateTimeCategory = useCallback(async (id, updates) => {
    const patch = { ...updates };
    if ('targetHours' in patch) patch.targetHours = Number(patch.targetHours) || 0;
    if ('floorThreshold' in patch) {
      patch.floorThreshold = patch.floorThreshold === null ? null : (Number(patch.floorThreshold) || 0);
    }
    await db.timeCategories.update(id, patch);
    await loadAll();
  }, [loadAll]);

  // Soft-delete: keep the row for historical resolutions to reference, but
  // mark inactive so it stops counting toward the weekly budget.
  const archiveTimeCategory = useCallback(async (id) => {
    await db.timeCategories.update(id, { active: false, archivedAt: Date.now() });
    await loadAll();
  }, [loadAll]);

  const unarchiveTimeCategory = useCallback(async (id) => {
    await db.timeCategories.update(id, { active: true, archivedAt: null });
    await loadAll();
  }, [loadAll]);

  // Hard delete — also removes associated time logs. Only use from a category
  // manager that confirms destructive intent.
  const deleteTimeCategory = useCallback(async (id) => {
    await db.timeCategories.delete(id);
    await db.timeLogs.where('categoryId').equals(id).delete();
    await loadAll();
  }, [loadAll]);

  const logTime = useCallback(async (categoryId, hours, date, note = '') => {
    const h = Number(hours);
    if (!Number.isFinite(h) || h <= 0) return null;
    await db.timeLogs.add({
      categoryId,
      date: date || localDateString(),
      hours: h,
      note,
      timestamp: Date.now()
    });
    await loadAll();
    return { hours: h };
  }, [loadAll]);

  const deleteTimeLog = useCallback(async (id) => {
    await db.timeLogs.delete(id);
    await loadAll();
  }, [loadAll]);

  // Selectors

  const getActiveTimeCategories = useCallback(() => {
    return timeCategories.filter(c => c.active !== false);
  }, [timeCategories]);

  // Sum hours per category across [fromDate, toDate] (both YYYY-MM-DD,
  // inclusive). Returns { [categoryId]: totalHours }.
  const getTimeTotalsInRange = useCallback((fromDate, toDate) => {
    const totals = {};
    for (const l of timeLogs) {
      if (l.date < fromDate || l.date > toDate) continue;
      totals[l.categoryId] = (totals[l.categoryId] || 0) + (l.hours || 0);
    }
    return totals;
  }, [timeLogs]);

  // Per-night totals for a category within a week. Returns an array of 7
  // numbers indexed 0..6 starting at weekStart (Monday). Missing nights are 0.
  const getNightlyTotalsForWeek = useCallback((categoryId, weekStart) => {
    const totals = [0, 0, 0, 0, 0, 0, 0];
    const start = new Date(weekStart + 'T12:00:00');
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const ds = localDateString(d);
      for (const l of timeLogs) {
        if (l.categoryId === categoryId && l.date === ds) {
          totals[i] += l.hours || 0;
        }
      }
    }
    return totals;
  }, [timeLogs]);

  // Upper bound (exclusive) of the current week — the next Monday.
  const getWeekEnd = useCallback((weekStart) => {
    const d = new Date(weekStart + 'T12:00:00');
    d.setDate(d.getDate() + 6);
    return localDateString(d);
  }, []);

  // ====== CHARACTER + INTERACTION OPERATIONS ======

  const getCharacterState = useCallback((id) => {
    return characters.find(c => c.id === id);
  }, [characters]);

  const isCharacterUnlocked = useCallback((id) => {
    return !!getCharacterState(id)?.unlocked;
  }, [getCharacterState]);

  // Gating for an interaction tier. Returns { ok: bool, reason?: string }.
  const canInteract = useCallback((characterId, tier) => {
    const char = getCharacterState(characterId);
    if (!char) return { ok: false, reason: 'Character not initialized.' };
    if (!char.unlocked) return { ok: false, reason: 'Character not unlocked yet.' };
    if (!isTierUnlocked(tier, char.level)) {
      const unlockLv = INTERACTION_TIERS[tier].unlockLevel;
      return { ok: false, reason: `Unlocks at Level ${unlockLv}.` };
    }
    const today = localDateString();
    if (char.lastInteractionDate === today) {
      return { ok: false, reason: 'You\u2019ve already spent time with them today.' };
    }
    const cost = INTERACTION_TIERS[tier].cost;
    if ((appState?.stardust || 0) < cost) {
      return { ok: false, reason: `Need ${cost} \u2728 (you have ${appState?.stardust || 0}).` };
    }
    return { ok: true };
  }, [getCharacterState, appState]);

  const purchaseInteraction = useCallback(async (characterId, tier) => {
    const gate = canInteract(characterId, tier);
    if (!gate.ok) return { ok: false, reason: gate.reason };

    const char = await db.characters.get(characterId);
    const tierDef = INTERACTION_TIERS[tier];
    const today = localDateString();
    const line = drawLine(characterId, tier, char.level);

    // Deduct Stardust
    const state = await db.state.get('app');
    await db.state.update('app', {
      stardust: Math.max(0, (state.stardust || 0) - tierDef.cost)
    });

    // Determine level-up BEFORE writing the log row, so we can store levelAtTime
    const levelAtTime = char.level;
    let newLevel = char.level;
    let newRp = char.rpTowardNext + tierDef.rp;
    let leveledUp = false;
    let heartEvent = null;
    let newTitle = null;
    let heldByChallenge = null;

    if (char.level < MAX_LEVEL) {
      const threshold = RP_THRESHOLDS[char.level];
      if (newRp >= threshold) {
        const nextLevel = char.level + 1;
        // A challenge can hold a level shut ("RP-then-gate"): you build RP to the
        // wall, but the level only opens once the tied challenge is completed.
        const gating = getChallengesForCharacter(characterId).find(c => c.gatesLevel === nextLevel);
        const gateOpen = !gating
          || challengeRuns.some(r => r.challengeId === gating.id && r.status === 'completed');
        if (!gateOpen) {
          // Held: cap RP at the wall (full bar), don't level, don't fire the scene.
          newRp = threshold;
          heldByChallenge = gating;
        } else {
          leveledUp = true;
          newLevel = nextLevel;
          newRp = newRp - threshold; // carry overflow into next level
          newTitle = getTitle(characterId, newLevel);
          // Persist heart event row (idempotent via compound key).
          await db.heartEvents.put({
            characterId,
            level: newLevel,
            timestamp: Date.now()
          });
          const he = getHeartEvent(characterId, newLevel);
          heartEvent = {
            characterId,
            level: newLevel,
            title: newTitle,
            text: he?.text ?? null,
            background: he?.background ?? null
          };
        }
      }
    } else {
      // At MAX_LEVEL — RP goes to totalRpEarned only; rpTowardNext stays at 0.
      newRp = 0;
    }

    // Write interaction log.
    await db.interactions.add({
      characterId,
      tier,
      date: today,
      timestamp: Date.now(),
      cost: tierDef.cost,
      rpGained: tierDef.rp,
      line,
      levelAtTime
    });

    // Update character row.
    await db.characters.update(characterId, {
      level: newLevel,
      rpTowardNext: newRp,
      totalRpEarned: (char.totalRpEarned || 0) + tierDef.rp,
      lastInteractionDate: today
    });

    await loadAll();
    return {
      ok: true,
      line,
      tier,
      cost: tierDef.cost,
      rpGained: tierDef.rp,
      leveledUp,
      newLevel,
      newTitle,
      heartEvent,
      held: !!heldByChallenge,
      heldByChallenge
    };
  }, [canInteract, loadAll, challengeRuns]);

  // ====== EVENT OPERATIONS ======

  const isEventPurchased = useCallback((eventId) => {
    return events.some(e => e.id === eventId);
  }, [events]);

  const canPurchaseEvent = useCallback((eventId) => {
    const ev = getEvent(eventId);
    if (!ev) return { ok: false, reason: 'Event not found.' };
    if (isEventPurchased(eventId)) return { ok: false, reason: 'Already purchased.' };
    if ((appState?.stardust || 0) < ev.cost) {
      return { ok: false, reason: `Need ${ev.cost} \u2728.` };
    }
    for (const gate of ev.requires || []) {
      if (gate.type === 'character_level') {
        const char = getCharacterState(gate.characterId);
        if (!char || char.level < gate.level) {
          const def = CHARACTER_DEFS[gate.characterId];
          return { ok: false, reason: `Requires ${def?.name || gate.characterId} at Lv ${gate.level}.` };
        }
      } else if (gate.type === 'event') {
        if (!isEventPurchased(gate.eventId)) {
          const req = getEvent(gate.eventId);
          return { ok: false, reason: `Requires: ${req?.title || gate.eventId}.` };
        }
      } else if (gate.type === 'challenge') {
        const done = challengeRuns.some(
          r => r.challengeId === gate.challengeId && r.status === 'completed'
        );
        if (!done) {
          const c = getChallenge(gate.challengeId);
          return { ok: false, reason: `Requires: ${c?.title || gate.challengeId}.` };
        }
      }
    }
    return { ok: true };
  }, [appState, getCharacterState, events, isEventPurchased, challengeRuns]);

  const purchaseEvent = useCallback(async (eventId) => {
    const gate = canPurchaseEvent(eventId);
    if (!gate.ok) return { ok: false, reason: gate.reason };

    const ev = getEvent(eventId);
    const state = await db.state.get('app');

    await db.state.update('app', {
      stardust: Math.max(0, (state.stardust || 0) - ev.cost)
    });

    await db.events.put({ id: ev.id, purchasedAt: Date.now() });

    // Character-unlock events are played as the character's Level 1 heart event —
    // the unlock IS the meeting. We persist an L1 heartEvents row so the Journal
    // can replay it, and return the heart event so the EventModal can show it.
    let heartEvent = null;
    if (ev.unlocks?.type === 'character') {
      const characterId = ev.unlocks.characterId;
      await db.characters.update(characterId, { unlocked: true });
      await db.heartEvents.put({
        characterId,
        level: 1,
        timestamp: Date.now()
      });
      const he = getHeartEvent(characterId, 1);
      heartEvent = {
        characterId,
        level: 1,
        title: getTitle(characterId, 1),
        text: he?.text ?? null,
        background: he?.background ?? null
      };
    }

    await loadAll();
    return { ok: true, event: ev, heartEvent };
  }, [canPurchaseEvent, loadAll]);

  // Heart event lookup for Journal replay — returns normalized { text, background } or null.
  const getHeartEventContent = useCallback((characterId, level) => {
    return getHeartEvent(characterId, level);
  }, []);

  const getInteractionsForCharacter = useCallback((characterId) => {
    return interactions.filter(i => i.characterId === characterId);
  }, [interactions]);

  const getHeartEventsForCharacter = useCallback((characterId) => {
    return heartEvents.filter(h => h.characterId === characterId)
      .sort((a, b) => a.level - b.level);
  }, [heartEvents]);

  // ====== CHALLENGE OPERATIONS ======
  //
  // Challenges are KEYS, not reward-dispensers: completing one records a
  // completion (which event `challenge` gates consult, and which the future
  // level-hold will read) and grants NO Stardust or RP. One active at a time.
  // Persisted in the `challenges` table as
  //   { id, challengeId, status: 'active'|'completed', startedAt, startDate, completedAt }.
  //
  // ACTIVATION (live): a challenge with a `gatesLevel` holds that level shut —
  // `purchaseInteraction` caps RP at the wall until the challenge is completed,
  // and `claimChallenge` opens the held level + records its heart event (which
  // surfaces as a Hearth letter). Completions also resolve event `challenge` gates.

  const activeChallengeRun = challengeRuns.find(r => r.status === 'active') || null;

  const isChallengeCompleted = useCallback(
    (challengeId) => challengeRuns.some(r => r.challengeId === challengeId && r.status === 'completed'),
    [challengeRuns]
  );

  // The (incomplete) challenge that holds a character's NEXT level shut, or null.
  // Drives the "held — complete X to advance" hint on the interaction screen.
  const getNextLevelGate = useCallback((characterId) => {
    const char = getCharacterState(characterId);
    if (!char || char.level >= MAX_LEVEL) return null;
    const gating = getChallengesForCharacter(characterId).find(c => c.gatesLevel === char.level + 1);
    if (!gating || isChallengeCompleted(gating.id)) return null;
    return gating;
  }, [getCharacterState, isChallengeCompleted]);

  // Evaluate a challenge's goal against current logs. `startDate` windows the
  // count/floor shapes to logs made since the challenge was armed.
  const evaluateChallenge = useCallback((challengeId, startDate) => {
    const def = getChallenge(challengeId);
    if (!def) return null;
    return evaluateGoal(def.goal, {
      habits,
      habitLogs,
      meals,
      tasks,
      fullDayDates: appState?.fullDayDates || [],
      today: localDateString(),
      startDate: startDate || null,
    });
  }, [habits, habitLogs, meals, tasks, appState]);

  const getActiveChallengeProgress = useCallback(() => {
    if (!activeChallengeRun) return null;
    return evaluateChallenge(activeChallengeRun.challengeId, activeChallengeRun.startDate);
  }, [activeChallengeRun, evaluateChallenge]);

  const canArmChallenge = useCallback((challengeId) => {
    const def = getChallenge(challengeId);
    if (!def) return { ok: false, reason: 'Challenge not found.' };
    if (isChallengeCompleted(challengeId)) return { ok: false, reason: 'Already completed.' };
    if (activeChallengeRun) {
      return activeChallengeRun.challengeId === challengeId
        ? { ok: false, reason: 'Already active.' }
        : { ok: false, reason: 'Another challenge is active.' };
    }
    // Prerequisite: the tied character must be met (unlocked).
    if (def.characterId) {
      const char = getCharacterState(def.characterId);
      if (!char || !char.unlocked) {
        const cdef = CHARACTER_DEFS[def.characterId];
        return { ok: false, reason: `${cdef?.name || def.characterId} not yet met.` };
      }
    }
    // Explicit requires — same vocabulary as events.js.
    for (const req of def.requires || []) {
      if (req.type === 'character_level') {
        const char = getCharacterState(req.characterId);
        if (!char || char.level < req.level) {
          const cdef = CHARACTER_DEFS[req.characterId];
          return { ok: false, reason: `Requires ${cdef?.name || req.characterId} at Lv ${req.level}.` };
        }
      } else if (req.type === 'event') {
        if (!isEventPurchased(req.eventId)) {
          const ev = getEvent(req.eventId);
          return { ok: false, reason: `Requires: ${ev?.title || req.eventId}.` };
        }
      } else if (req.type === 'challenge') {
        if (!isChallengeCompleted(req.challengeId)) {
          const c = getChallenge(req.challengeId);
          return { ok: false, reason: `Requires: ${c?.title || req.challengeId}.` };
        }
      }
    }
    return { ok: true };
  }, [activeChallengeRun, isChallengeCompleted, getCharacterState, isEventPurchased]);

  const getChallengeStatus = useCallback((challengeId) => {
    if (isChallengeCompleted(challengeId)) return 'completed';
    if (activeChallengeRun?.challengeId === challengeId) return 'active';
    return canArmChallenge(challengeId).ok ? 'available' : 'locked';
  }, [isChallengeCompleted, activeChallengeRun, canArmChallenge]);

  const armChallenge = useCallback(async (challengeId) => {
    const gate = canArmChallenge(challengeId);
    if (!gate.ok) return { ok: false, reason: gate.reason };
    await db.challenges.add({
      challengeId,
      status: 'active',
      startedAt: Date.now(),
      startDate: localDateString(),
      completedAt: null,
    });
    await loadAll();
    return { ok: true };
  }, [canArmChallenge, loadAll]);

  const abandonChallenge = useCallback(async () => {
    if (!activeChallengeRun) return { ok: false, reason: 'No active challenge.' };
    await db.challenges.delete(activeChallengeRun.id);
    await loadAll();
    return { ok: true };
  }, [activeChallengeRun, loadAll]);

  const claimChallenge = useCallback(async () => {
    if (!activeChallengeRun) return { ok: false, reason: 'No active challenge.' };
    const def = getChallenge(activeChallengeRun.challengeId);
    const progress = evaluateChallenge(activeChallengeRun.challengeId, activeChallengeRun.startDate);
    if (!progress?.met) return { ok: false, reason: 'Not complete yet.' };
    await db.challenges.update(activeChallengeRun.id, {
      status: 'completed',
      completedAt: Date.now(),
    });

    // Activation: completing the challenge opens the level it was gating. If the
    // character has already built RP to the wall (held at gatesLevel-1), open the
    // level now and record its heart event (it surfaces as a Hearth letter — heart
    // events don't auto-open). If they haven't hit the wall yet, the gate is simply
    // cleared and the next interaction that crosses the threshold will level them.
    let opened = null;
    if (def?.characterId && def?.gatesLevel) {
      const heldLevel = def.gatesLevel - 1;
      const char = await db.characters.get(def.characterId);
      if (char && char.level === heldLevel && (char.rpTowardNext || 0) >= RP_THRESHOLDS[heldLevel]) {
        const newLevel = def.gatesLevel;
        await db.heartEvents.put({ characterId: def.characterId, level: newLevel, timestamp: Date.now() });
        await db.characters.update(def.characterId, { level: newLevel, rpTowardNext: 0 });
        opened = { characterId: def.characterId, level: newLevel, title: getTitle(def.characterId, newLevel) };
      }
    }

    await loadAll();
    return { ok: true, challenge: def, opened };
  }, [activeChallengeRun, evaluateChallenge, loadAll]);

  // ====== THE PHONE (habit widget) ======
  // The widget keeps its own copy of today's habits and a queue of taps. On
  // open, and each time the app comes back to the front: file the taps as real
  // completions (Stardust and all), then the effect below sends the widget the
  // fresh picture.
  const toggleHabitRef = useRef(null);
  toggleHabitRef.current = toggleHabit;
  const fileWidgetTaps = useCallback(async () => {
    if (!nativeApi.isNative) return;
    const queue = await nativeApi.takeQueue();
    if (!queue.length) return;
    await rolloverIfNeeded();
    const state = await db.state.get('app');
    const today = state?.habitDay || getHabitDayFor(state?.dayRolloverHour ?? 0);
    const boundary = state?.dayBoundary || 0;
    for (const tap of queue) {
      const habit = await db.habits.get(tap.habitId);
      if (!habit) continue;
      const repeatable = habit.type === 'repeatable';
      const earn = stardustForDifficulty(habit.difficulty);
      if (tap.day === today) {
        if (!repeatable) {
          const logs = await db.habitLogs.where({ date: today, habitId: tap.habitId }).toArray();
          if (logs.some(l => l.timestamp >= boundary)) continue;       // already kept in the app
          if (logs.length) {
            // an older log sits on today's date (the day was restarted by hand):
            // toggleHabit would read it as "untick", so log this one directly
            await db.habitLogs.add({ habitId: tap.habitId, date: today, timestamp: Date.now() });
            await awardStardust(earn);
            continue;
          }
        }
        await toggleHabitRef.current(tap.habitId);                       // full path: bonuses included
      } else {
        // tapped on a day that has since ended: log it on that day, plain Stardust
        if (!repeatable && await db.habitLogs.where({ date: tap.day, habitId: tap.habitId }).first()) continue;
        await db.habitLogs.add({ habitId: tap.habitId, date: tap.day, timestamp: tap.ts || Date.now() });
        await awardStardust(earn);
      }
    }
    await loadAll();
  }, [awardStardust, loadAll]);
  fileWidgetTapsRef.current = fileWidgetTaps;

  useEffect(() => {
    if (loading || !nativeApi.isNative) return;
    fileWidgetTaps();
    const onVisible = () => { if (!document.hidden) fileWidgetTaps(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [loading, fileWidgetTaps]);

  useEffect(() => {
    if (loading || !nativeApi.isNative) return;
    const list = habits
      .filter(h => h.active !== false)
      .slice().sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
      .map(h => ({ id: h.id, name: h.name, icon: h.icon || '', type: h.type || 'daily' }));
    nativeApi.widgetSync({
      habits: list,
      rollover: appState?.dayRolloverHour ?? 0,
      day: getHabitDay(),
      done: getTodayHabitCounts(),
    });
  }, [loading, habits, habitLogs, appState, getHabitDay, getTodayHabitCounts]);

  // Export data
  const handleExport = useCallback(async () => {
    const data = await exportAllData();
    if (nativeApi.isNative) {
      await nativeApi.shareBackup(`brackroot-tracker-${localDateString()}.json`, JSON.stringify(data, null, 2));
      return;
    }
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brackroot-tracker-${localDateString()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  // Import data
  const handleImport = useCallback(async (file) => {
    const text = await file.text();
    const data = JSON.parse(text);
    await importAllData(data);
    await loadAllBase();
  }, [loadAllBase]);

  // Reset
  const handleReset = useCallback(async () => {
    await resetAllData();
    await loadAll();
  }, [loadAll]);

  if (loading) return null;

  return (
    <StoreContext.Provider value={{
      appState,
      expenses,
      meals,
      habits,
      habitLogs,
      categories,
      tasks,
      characters,
      interactions,
      events,
      heartEvents,
      timeCategories,
      timeLogs,
      weeklyResolutions,
      tags,
      addTimeCategory,
      updateTimeCategory,
      archiveTimeCategory,
      unarchiveTimeCategory,
      deleteTimeCategory,
      logTime,
      deleteTimeLog,
      getActiveTimeCategories,
      getTimeTotalsInRange,
      getNightlyTotalsForWeek,
      getWeekEnd,
      getWeekExpenses,
      getWeekSpentByCategory,
      getMonthSpentByCategory,
      calculateStardust,
      logExpense,
      deleteExpense,
      deleteMeal,
      toggleHabit,
      getTodayCompletedHabits,
      getTodayHabitCounts,
      getHabitStreak,
      getHabitStats,
      addHabit,
      updateHabit,
      archiveHabit,
      unarchiveHabit,
      deleteHabit,
      addCategory,
      updateCategory,
      archiveCategory,
      unarchiveCategory,
      deleteCategory,
      getHabitDay,
      startNewDay,
      setDayRolloverHour,
      logMeal,
      addTask,
      completeTask,
      uncheckTask,
      deleteTask,
      updateTask,
      addTag,
      updateTag,
      deleteTag,
      getCharacterState,
      isCharacterUnlocked,
      canInteract,
      purchaseInteraction,
      canPurchaseEvent,
      isEventPurchased,
      purchaseEvent,
      getHeartEventContent,
      getInteractionsForCharacter,
      getHeartEventsForCharacter,
      activeChallengeRun,
      isChallengeCompleted,
      getNextLevelGate,
      canArmChallenge,
      getChallengeStatus,
      getActiveChallengeProgress,
      evaluateChallenge,
      armChallenge,
      abandonChallenge,
      claimChallenge,
      handleExport,
      handleImport,
      handleReset,
      // nudges
      openNudges,
      nudgeLog,
      nudgeStatus,
      nudgesEnabled,
      nudgesAvailable,
      enableNudges,
      disableNudges,
      setNudgeDailyTime,
      answerNudge,
      sendTestNudge,
      refreshNudges
    }}>
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  return ctx;
}
