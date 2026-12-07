// The Android app's side of things (Capacitor). In a browser every call here
// is a quiet no-op, so the web build is untouched.
//
// The native half lives in android/app/src/main/java/com/thevfp/brackroot/:
//   HabitWidget   — today's habits on the home screen; a tap is queued
//   Reminders     — nudges fired by the phone, answered from the notification
//   HabitWidgetPlugin ("Brackroot") — the bridge these functions call

const C = typeof window !== 'undefined' ? window.Capacitor : null;
export const isNative = !!(C && C.isNativePlatform && C.isNativePlatform() && C.nativePromise);
const call = (method, opts) => C.nativePromise('Brackroot', method, opts || {});

// ── Habit widget ─────────────────────────────────────────────────────────
// payload: { habits:[{id,name,icon,type}], rollover, day, done:{id:count} }
export async function widgetSync(payload) {
  if (!isNative) return;
  try { await call('sync', { json: JSON.stringify(payload) }); } catch { /* best-effort */ }
}

// Taps the widget (or a notification's "Did it") took while the app was away:
// [{ habitId, day:'YYYY-MM-DD', ts }]
export async function takeQueue() {
  if (!isNative) return [];
  try { return JSON.parse((await call('takeQueue')).queue || '[]'); } catch { return []; }
}

// ── Nudges, fired by the phone ───────────────────────────────────────────
// Same shape the nudge server answers with, so the store and the Hearth
// don't care which one they're talking to.
function shape(r) {
  let s = {};
  try { s = JSON.parse(r.json || '{}'); } catch { /* empty */ }
  return { open: s.open || [], log: s.log || [], subscribed: true, permission: r.permission, ok: true };
}
export async function setReminders(enabled, items, ask = false) {
  return shape(await call('setReminders', { enabled, items: JSON.stringify(items || []), ask }));
}
export async function reminderState() { return shape(await call('reminderState')); }
export async function answerReminder(nudgeId, answer) { return shape(await call('answerReminder', { nudgeId, answer })); }
export async function testReminder() { return shape(await call('testReminder')); }

// The page a tapped notification (or the widget's heading) asked for, e.g.
// "./?tab=habits&habit=3". Handed over one time.
export async function takeRoute() {
  if (!isNative) return '';
  try { return (await call('takeRoute')).route || ''; } catch { return ''; }
}

// A WebView can't download a file, so the backup goes to the share sheet.
export async function shareBackup(name, json) {
  await call('shareBackup', { name, json });
}

// The strips behind the clock and the gesture bar take the day / dusk / night paper colour.
const PAPER = { day: '#FBF4E6', dusk: '#E7CFB0', night: '#2A2438' };
export function setBars(theme) {
  if (!isNative) return;
  call('setBars', { color: PAPER[theme] || PAPER.day, dark: theme === 'night' }).catch(() => {});
}
