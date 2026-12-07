# Changelog

All notable changes to Brackroot Academy are documented here.

## 2026-12-06 — An Android app, a habit widget, and no more Tasks

### Added
- **Brackroot is now an Android app** as well as a web app (Capacitor wrapper in `android/`, app id `com.thevfp.brackroot`). `npm run build:native` makes the bundle, `gradlew assembleDebug` makes the APK. The web build is unchanged: `src/native.js` is the only bridge and does nothing in a browser.
- **Home-screen habit widget.** Today's habits, tap one to keep it. A tap is marked at once and queued on the phone; the app files the queue the next time it opens, through the same path as a tap inside the app, so Stardust and bonuses apply. Tapping a daily habit again unticks it while the tap is still queued. A tap made on a day that has since ended is logged on that day.
- **Nudges fired by the phone.** In the app, reminders are alarms set on the phone, with *Did it* / *Later* / *Skip* on the notification itself. *Did it* on a habit nudge keeps the habit. Open nudges still wait on the Hearth. Alarms are set again after a restart, an app update, and a change of clock or time zone.
- **Reconnect nudges** (web version): when the push service has dropped this device, Settings says so and offers a button that takes a fresh subscription.
- Export in the app goes to the share sheet, since a WebView can't download a file.

### Removed
- **The Tasks page.** To-dos live in Brackroot Desk. Tend is habits only; the Hearth's "Tasks done" row, task reminders, task tags and the Tasks home-screen shortcut are gone. Task records stay in the database and still show in Insights history.

### Changed
- **SGC Elections** is now "journal on 8 days and keep 40 habits" (was "finish 12 tasks").
- In the app the nudge server is not used. The record of answers lives on the phone (`brackroot.reminders` preferences) and `GET /api/log` only covers the web version.

## 2026-10-15 — Nudges: reminders that come to you (push notifications)

### Added
- **Nudges.** The app can now send push notifications even when it's closed, on any device the PWA is installed on. Three kinds: the **daily log** nudge (one time a day, set in Settings → Nudges, default 10:00 AM; opens the Hearth), **task reminders** (a "Remind me" time on any task with a date or weekly days — opens Tasks with that task highlighted), and **habit reminders** (a daily "Remind me" time on the habit's edit page — opens Habits with the habit highlighted).
- **Nudges wait on the Hearth until you answer them**: *Did it* / *Later* (an hour's snooze, then it re-fires) / *Skip*. A nudge that's still unanswered when the same reminder fires again is closed as *ignored*. Every answer is logged with how long it took, so the pattern can be looked at honestly later. The app icon badge shows how many are waiting (where the OS supports it).
- **Settings → Nudges**: switch on (asks for notification permission), status line, daily-log time, and a *Send a test nudge* button.
- **Server** (`api/`, Vercel Node functions + a private Vercel Blob store): `sync` (the app mirrors its schedule + push subscription up whenever it changes), `state`, `answer`, `test`, and the admin-only `tick` (fired every 10 minutes by `.github/workflows/nudge-tick.yml`) and `log` (the accountability record). Each device has its own document keyed by a random 32-hex id generated in the app; the id doubles as that device's credential and is deliberately left out of the JSON export.
- `scripts/nudges-setup.ps1` provisions the server side once `vercel login` has been done; secrets live in the gitignored `.env.local`.

### Changed
- The service worker is now a custom one (`src/sw.js`, vite-plugin-pwa `injectManifest`) — same precaching + offline navigation as before, plus `push` / `notificationclick` handlers. Notification taps reuse the open app window instead of opening a second copy.
- Export/import now round-trips `dayRolloverHour` and `nudgeDailyTime` (it never carried the rollover hour before). `nudgesEnabled` is per-device and is preserved across an import rather than taken from the backup.
- Tasks carry an optional `remindAt` (`'HH:MM'`), habits too; no Dexie schema bump needed (unindexed fields).

## 2026-07-12 — Challenge level-gating goes live + Tally tweaks

### Added
- **Challenges now actually gate a relationship level — the engine is no longer dormant.** A challenge with a `gatesLevel` holds that level shut: you build RP to the wall, but the level only opens once you complete the tied challenge. Concretely, **Brendan's Level 4 is held behind *SGC Elections*.** Interactions cap his RP at the L3→L4 threshold (bar reads full, no overflow wasted), and the interaction screen shows the gate — "Lv 4 opens by completing 'SGC Elections'", or "Held at Lv 3 …" once you're at the wall. **Claiming the challenge opens the held level and records its heart event**, which surfaces as the "A letter is waiting" card on the Hearth (heart events don't auto-open). If you finish the challenge *before* reaching the wall, the gate simply clears and your next interaction levels you up normally.
  - Store: `purchaseInteraction` holds at a gated threshold instead of leveling; `claimChallenge` performs the deferred level-up + heart-event on claim; new `getNextLevelGate(characterId)` helper drives the hint. Verified end-to-end (hold → claim → Lv 4 + letter).

### Changed
- **Today's Tally** on the Hearth: "Tasks done" is now a plain **counter** (was `done / total`), and a new **"Spent today"** row shows the day's dollar spend (CAD).

## 2026-07-12 — The active challenge shows on the Hearth

### Added
- **The Hearth now surfaces the challenge you're currently taking on.** When a challenge is armed, a card appears under Today's Tally: its in-world title, the tied character and the relationship level it unlocks, and **live progress** — composite goals (like SGC Elections) render each part as its own bar (e.g. "days journaled 3/8", "tasks done 5/12"). A **View →** button (or **Claim →** once the goal is met) jumps straight to Campus → Challenges. Nothing shows when no challenge is armed. Reads from the same store engine as the Challenges page, so progress is always in sync.

### Changed
- **Campus takes an initial sub-page** (Map / Events / Challenges), the same way Tend and Ledger already do, so the app can deep-link into a specific Campus view. Also added a `?tab=challenges` deep link.

### Fixed
- **`.bk-btn` (the gold "key" buttons) inverted to near-white text on gold at night** — same root cause as the contrast pass below (`--bk-ink-strong` flips in the night theme). Now uses the constant `--text-dark`.

## 2026-07-12 — Night-mode text contrast on the gold spine

### Fixed
- **Gold buttons were near-illegible in the night theme.** `--text-dark` (the ink used on gold — primary CTAs like "Add" / "Add Habit", the selected difficulty/habit-type/meal pickers, the "New Day" highlight, and the heart-event Continue button) was aliased to `--bk-ink-strong`, which the night theme flips to near-white. Since the gold spine is constant across day/dusk/night, that put pale text on bright gold after dark. `--text-dark` is now a fixed dark brown in every theme, so on-gold text stays crisp at night. (This was the real cause behind the "hard to see" report — a contrast bug, not the font face.)

## 2026-07-12 — Tend & Hearth polish batch

A round of usability fixes from a play-through.

### Changed
- **Snacks no longer count toward the "Meals logged" goal.** The Hearth tally's `Meals logged · X / 3` now counts only breakfast / lunch / dinner; snacks stay in the "Earned Today" Stardust figure but don't fill one of the three squares.
- **Tasks now match Habits: add-box at the bottom, newest task at the bottom.** The task add-form moved from the top of the screen to below the lists, and the default "Added" order is now oldest-first, so a freshly added task appears at the end of Today (the way new habits already append to the habit list).
- **Selected buttons are now obviously selected.** The difficulty (Easy / Medium / Hard), habit-type, and meal type/source pickers used a barely-visible 10 %-gold wash for the selected state; they're now a solid gold fill with dark ink text and a double pixel-edge, so the current choice reads at a glance.
- **Tasks and time entries follow the day-rollover hour, not calendar midnight.** Task Today/Overdue/Upcoming bucketing and the default date on a new time entry now use the same rollover-aware "today" as the habit checklist (Settings → Day & Rollover). Hours or tasks logged after midnight but before your set rollover hour stay on the correct day.

### Removed
- **The "Recent Interactions" list is gone from Journal character cards.** The expanded card now shows the Seal and the Heart Events history only; day-to-day chat lines no longer pile up there. (Interaction data is still tracked for RP — it's just not surfaced.)
- **Heart events no longer auto-open.** Leveling a character up (or unlocking a new one) used to seize the screen with the scene immediately. Now the scene is recorded and waits as the "A letter is waiting" card on the Hearth, to read when you like. Character-unlock intros can still be replayed from the Event's Replay button, and any heart event opens from the Hearth letter or the Journal.

## 2026-07-12 — Challenge engine groundwork (dormant)

### Added
- **The Challenges system's engine**, built content-independent so it can exist ahead of the gated heart-event scenes (see the vault spec). Three new pieces:
  - **`data/challengeGoals.js`** — pure goal evaluators for every goal shape: `streak`, `count` (cumulative / quality-tier / full-day-run), `per_day_floor`, `comeback`, and `composite` (duo/group). Reads the habit/meal/task/full-day logs already tracked; no new data. Covered by 15 unit cases.
  - **`data/challenges.js`** — the challenge definition format (tied character, gated level, goal, prerequisites) plus a **provisional** demo set (one per shape) that exercises the engine.
  - **Store engine** — arm / abandon / claim a challenge (one active at a time), live progress, and status grouping, persisted in the existing `challenges` table. The event-side `gate.type === 'challenge'` check is now live (consults completions) instead of hard-locked.
- **A functional Challenges page** (replacing the "Coming in Phase 4" placeholder): available / active (with progress bar) / locked (with reasons) / completed.

### Notes
- **Dormant by design.** Completing a challenge currently *records* the completion but does not yet open a relationship level or fire its heart event — that "activation" (the RP-then-gate level-hold in `purchaseInteraction`) ships alongside the gated scenes, since the scene is the reward. Nothing player-facing changes in the interaction/level-up loop.
- The demo challenges are flagged **Provisional** in the UI; their gated levels and goal magnitudes are placeholders pending the per-character arc writing. No schema change (rides on the habit `key` slug added 2026-06-27).

## 2026-06-28 — Brendan starts talking (tier 1–2 lines + hang-outs)

### Added
- **Brendan Selma's day-to-day lines are in.** Ported his finished vault drafts into the app: **Chat** at Lv 1–3 (6 lines) and Lv 4–6 (6 lines), plus his **Hang Out** beats at Lv 4–6 (6 prose scenes). Until now he met you in a fully-written L1 heart event and then fell back to the `[stub]` placeholder for every interaction — now Chat and (once unlocked at Lv 4) Hang Out draw from real pools. His voice: composed, dry, control-as-care; regard shown through attention and acts of service, never flattery.

### Notes
- Faithful port, no rewriting — Chat lines stripped of their markdown quote-wrapping, Hang Out prose keeps its embedded dialogue. Lv 7–10 (late Chat/Hang Out/Bond + capstone) stay intentional stubs, held for interweaving with the other character arcs. Source of truth remains the vault: `Life Tracker App/Brendan/Brendan Selma — Line Pool.md`. No code or schema changes — `drawLine` picks up the populated pools immediately.
- Ran the lines past the loremaster. One catch: a mid-tier Chat line had Brendan name "the Wind" (Ellene's private secret no NPC may know) while brushing off a first-year — off on two counts. Reworked into a flat, unbothered "message delivered" line that keeps him perfectly courteous rather than dismissive.

## 2026-06-28 — Join the SGC (Brendan is reachable)

### Added
- **A new narrative event: "Join the Student Governance Council" (100 ✨), which unlocks Brendan Selma.** Brendan was previously gated behind the unbuilt *SGC Elections* challenge (Phase 4), so he — and everyone downstream of him — couldn't be unlocked at all. Now joining the SGC is the door in: purchasing it meets Brendan and plays his Level 1 heart event, the same as the other character-unlock events. This also un-walls **Richard** (needs Brendan Lv 2) and **Peter** (needs Brendan Lv 3).

### Changed
- Brendan's `unlockEventId` now points at `join_sgc` instead of `sgc_elections`. The *SGC Elections* challenge is being repurposed from his unlock into a **gate on his Level 5 heart event** ("Chair and Vice") — wiring for that is still ahead.

### Notes
- No schema change — `join_sgc` is just a new row in `EVENTS`, so it surfaces in the Events list and Map automatically. Cost (100 ✨) sits between Marlow (50) and Sophia (150); easy to retune.

## 2026-06-27 — Sophia's chat line pool (early + mid)

### Added
- **Sophia Barnes now talks.** Wrote her **Chat-tier** lines for the first two level brackets — early (Lv 1-3, Housemate → Scariest One in the Room) and mid (Lv 4-6, Divines Mascot → She Hears It Too), drawn at random when you Chat with her. Each bracket mixes her core character beats with lighter casual lines and observations about Marlow, Brendan, and Ellene. Her voice: precise, dry, self-contained — warmth shown through action, never flattery; the 1am kitchen is the spine. Late (7-9) and capstone (10) are intentionally left as stubs until that arc is mapped.
- **Loremaster agent** (`.claude/agents/loremaster.md`) — a read-only canon-auditor for line-pool / heart-event drafts. It reads the app bibles, Arc Matrices, and Writing Brief and flags inconsistencies (wrong house/magic, lore a character couldn't know, timeline slips, voice drift, quoted scenes); the author then addresses the findings. Used it to vet this pool.

### Notes
- Chat tier only, brackets 1-2 — Hang Out and Bond pools (and late/capstone Chat) remain stubs that fall back to the visible `[stub]` placeholder. No code or schema changes; `drawLine` picks up populated pools immediately. Lines are mirrored to the vault at `Life Tracker App/Sophia/Sophia Barnes — Line Pool.md`.

## 2026-06-27 — Insights: the Daily Recap (a new Journal sub-page)

### Added
- **A new third sub-page in Journal — Insights.** It's a calm, read-only "diary page the app writes for you" from what you already logged. Land on today, step back a day with the `‹ ›` keys, or tap the date plaque to open a **month calendar** and jump to any past day. Each day is rendered as an **Almanac entry**: a single cozy-book panel with a dated masthead, a factual one-line tally, and ruled ledger sections — **Habits · Tasks · Meals · Spending · Time · Visits** — each a dotted-leader row. Habits show `kept` or `×N`; meals show their type + a source glyph (🏠 home-cooked · 🍴 dining out · 🛵 delivery · 🥡 prepped); spending carries a gold day total; time sums hours per category; visits list who you spent time with.
- **Warm empty + sparse states.** A day with nothing logged shows a soft in-world line (`The page rests empty`) and a *Return to today* key instead of a wall of zeroes; a thin day reads e.g. `1 habit · 1 meal — a slow day`. Empty sections simply vanish — the page never scores or scolds.
- **Month-calendar date picker** with gold dots on days that have any entry, today/selected highlighting, faded future days, and a one-tap `↩ Today`.

### Changed (same-day polish)
- Lightened the masthead: dropped the date-plaque calendar glyph, switched the date/arrow keys (and the calendar's keys) from the chunky 2px raised box to a **thin 1px outline**, and removed the calendar's `✕` (tap outside to close, as is conventional).
- Made the tally line **upright** (was italic, which was hard to read) and let the **spending amounts and time hours render at normal weight** — DotGothic16 is single-weight, so the previous `700` only produced heavy faux-bold. The gold spending **total** stays emphasized.

### Notes
- **Pure reference layer** — nothing here earns or spends Stardust, shifts RP, or unlocks anything, and there's no editing; logging stays in Ledger/Tend. No schema changes: every block reads existing dated tables (`habitLogs`, `tasks` by `completedAt`, `meals`, `expenses`, `timeLogs`, `interactions`). Built in the pixel system's `--bk-*` tokens, so it themes across day/dusk/night automatically. A Trends/rollups view is a planned Phase-2 sibling.

## 2026-06-27 — Archive habits (keep their history)

### Added
- **Habits can now be archived instead of deleted.** Open a habit (hold it in the list) and tap **🗃️ Archive** to retire it: it drops out of the daily checklist but keeps every completion log, so past days stay truthful (and the upcoming **Insights** day-recap will be able to show it). Archived habits live behind a collapsible **Archived (N)** shelf below the list — tap one to view its history or **↺ Restore** it.

### Changed
- **Deleting a habit is now clearly the destructive option.** It still erases the habit *and its entire history* from past days, and the confirm dialog now says so and points to Archive as the non-destructive choice. Previously archive didn't exist, so deleting was the only way to retire a habit — which silently destroyed its history. This mirrors how Spend and Time categories already work (archive keeps history; delete cascades).

### Notes
- No schema bump — habits gain non-indexed `active` / `archivedAt` fields (same shape as categories). Existing habits with neither field are treated as active, so nothing changes on upgrade. The fields ride along in JSON export/import automatically.

## 2026-06-27 — Stable habit keys (groundwork for Challenges)

### Added
- **Default habits now carry a stable `key` slug** (`journal`, `tidy`, `read`, `walk`, `creative-writing`, `cook`, plus the rest). This is the durable handle the upcoming **Challenges** system needs to tie a habit to a character (Journal → Marlow, etc.) — the auto-increment `id` differs per install and a name can be renamed, so neither could be referenced from code. User-created habits have no key.

### Notes
- Schema bumped to **v10** (the `habits` table gains an indexed `key`). The upgrade backfills existing default habits by name; a default that was renamed won't be matched (acceptable — it just isn't challenge-referenceable until re-created). JSON import backfills the same way for pre-v10 payloads, and export is now v10.
- No visible UI change — this is pure groundwork. The Challenges feature itself remains unbuilt (see the vault spec); this only lays the identity rail it will ride on.

## 2026-06-26 — Tasks page redesign: collapsible capture + a calmer control bar

### Changed
- **The add form is capture-first now.** It opens collapsed to just the title field + **Add**, with **summary pills** beneath (e.g. `Medium · No tag · Anytime`) showing what's currently set. Tap a pill or the **Details ▾** toggle to reveal the full controls (difficulty, project tag, schedule) under labelled sections. The common path is type → Add; the secondary controls stay out of the way until you want them. Selections are sticky between adds, so logging several tasks in a row keeps your difficulty/tag.
- **The filter + sort controls moved into one tidy panel** ("Viewing" / "Sort"), with the larger, easier-to-tap chip size. The difficulty sort is relabelled **Energy** (Easy→Hard, tap to flip) to match how it's actually used — "what can I take on right now?"
- **The tag filter row is a single swipeable line** with the native scrollbar hidden. Instead of an ugly grey scrollbar, a soft edge-fade + chevron appears on the right only while there's more to scroll toward, and disappears once you reach the end. Scales cleanly to many (or long, emoji-laden) tag names without wrapping or shoving the list down.
- Chips and pills now follow the pixel system's squared, ink-outlined treatment (selected = filled ink), and the whole add form sits in its own framed card.


### Added
- **Project tags for tasks.** Tasks can now carry a single project tag (e.g. `Brackroot`, `Errands`), created and managed in **Settings → Manage Task Tags**. The intent: make Brackroot the quick-capture home for project ideas/to-dos — tag + difficulty assigned right at capture, no separate "organize later" step.
- **Per-tag reward toggle.** Each tag has an **Earns Stardust** switch. Turn it **off** and tasks under that tag keep their difficulty purely as an *energy label* (still set, still sorts) but pay **no Stardust** when completed. This is for "menu" projects — the idea is to reward yourself once for a whole work block (a recurring "vibe code day" task), not per small item, so the menu items don't dilute the economy or feel like obligations.
- **Filter bar.** `Untagged` (the default view — your real-life to-dos), one chip per tag, and `All`. The untagged-default keeps the daily list honest: project menus stay hidden until you deliberately filter into them. **Overdue tasks always show regardless of the filter** — overdue is a safety surface and shouldn't be hideable.
- **Sort control.** `Added` (newest first), `A–Z`, and `Difficulty` (Easy→Hard by default, tap again to flip). The difficulty sort pairs with the energy framing — "I'm low on energy, what's easy?" Sorting applies to the Today bucket (the shoppable menu); Overdue and Upcoming stay in date order.
- A tag chip now shows on each task row, and reward-off tasks display their difficulty tier (e.g. *Easy*) in muted text instead of a Stardust value.

### Notes
- The tag picker, filter, and sort controls only appear once you've created at least one tag — until then the Tasks view is unchanged.
- Schema bumped to **v9** (new `tags` table; tasks gain a nullable `tagId`). Deleting a tag untags its tasks rather than deleting them. Tags are included in JSON export/import.

## 2026-06-21 — New app icon: cozy pixel Stardust star

### Changed
- **Reskinned the app icon + PWA install assets** from the old dark-academia castle (🏰 + serif "BRACKROOT" on near-black) to a cozy pixel **Stardust star** — a gold north-star on brand indigo, echoing the ✦ currency mark. Covers the favicon, the 192/512 PWA icons (incl. the maskable one, with extra safe-zone padding so the circle mask doesn't clip it), and the three home-screen shortcut glyphs (Habits = check, Tasks = list, Time = hourglass), all on the cream/gold/indigo system.
- **Manifest cleanup** — `theme_color`/`background_color` moved off `#1a1410` to paper cream `#FBF4E6` (matching the day theme + `index.html`), and the stale "cozy dark academia spending tracker" description is now "cozy pixel-art life tracker".

### Removed
- The dead iOS `apple-touch-icon` link in `index.html` — it pointed at a non-existent `icons/icon-192.png` (a guaranteed 404). Android, the target platform, uses the manifest's maskable icon, so the new star already shows correctly there; the iOS-only tag was just dead weight.

## 2026-06-21 — Switch the UI font to DotGothic16

### Changed
- **Swapped the primary font from VT323 to DotGothic16.** VT323 fixed the readability gripes but read small and narrow — noticeably so on buttons. DotGothic16 keeps the clean straight-bar **H** and distinct numerals (the `88` stays legible), but reads at a fuller, more comfortable size with a softer, cozier pixel texture. Bundled as a latin-subset woff2 (`DotGothic16-latin.woff2`, ~10 KB); the now-unused `VT323-latin.woff2` is removed. Micro/eyebrow labels still keep Silkscreen, wordmark still Jersey 10.

## 2026-06-21 — Tappable "Back" on the habit detail page

### Fixed
- **The habit detail page's "Back" button was tiny** — it used the 8px Silkscreen micro-label style (meant for eyebrow captions), so it was hard to read and barely tappable. It's now a normal `.btn-secondary` button, matching the "Back" control on the category managers.

## 2026-06-21 — Readable numbers + a cleaner H (VT323 everywhere)

### Changed
- **Swapped the app's primary font from Pixelify Sans to VT323.** Two long-standing readability gripes, one fix: Pixelify's numerals were cramped — Stardust counts worst of all, where `88` read like two filled-in `0`s — and its capital **H** had a triangular crossbar. VT323 (already the fallback face) has clean, distinct numerals with a wide-open `8`, and a plain straight-bar **H**, while still reading comfortably across long heart-event prose. It's bundled as a self-hosted woff2 (`VT323-latin.woff2`) so the offline PWA never drops to a system font. The narrow micro/eyebrow labels keep Silkscreen, and the wordmark keeps Jersey 10.
- **Dropped Pixelify Sans entirely** — its `@font-face`, the `PixelifySans-latin.woff2` bundle, and its now-dead fallback in the font stacks are all removed, trimming the precached PWA payload.

## 2026-06-21 — Habit detail page (edit + history)

### Added
- **Each habit now has a detail page** — **hold** any habit on the list to open it. One place to both edit the habit (icon, name, type, difficulty, delete) and see how it's been going. Answers "how am I doing with this habit?" right where the habit lives, instead of in a separate tab. The history section has a range toggle (**Week · 2 weeks · Month · All**, defaulting to Month) and shows:
  - a **day-by-day heatmap** for the window — filled = done; for repeatable habits (water, meals) the cell darkens with the number of taps, so you see intensity, not just yes/no;
  - **X / N days hit** plus **done rate** (daily) or **avg per day** (repeatable);
  - the current streak and an all-time **best streak**.
- No new data is stored — this reads the existing timestamped `habitLogs`, so history reaches back to whenever a habit was first logged.

### Changed
- **Editing a habit now happens on its detail page** rather than inline in the list. Holding a habit opens the page; tapping still checks off / increments as before.

### Fixed
- **Duplicate default habits cleaned up.** A StrictMode-driven race on first launch could seed the default habits twice, leaving two of every habit ("Drink water" ×2, etc.). The seed now runs exactly once (a shared boot lock), and a self-healing migration merges any existing duplicates on launch — keeping one copy and moving the other's check-off history onto it, so no streaks are lost.

## 2026-06-21 — Reorder the nav

### Changed
- **Bottom-nav order is now Hearth · Ledger · Tend · Campus · Journal** (was Hearth · Ledger · Journal · Campus · Tend) — ordered by Ellene's most-used pages.

## 2026-06-21 — Character symbols

### Changed
- **Updated each character's symbol** to their canonical personal emblem: Marlow 🗝️ key, Brendan 👑 crown, Sophia 🕯️ candle, Richard 🪞 mirror, Peter 🩸 blood, Diana 🌙 crescent moon. These flow through everywhere the symbol shows — the Journal crests, the Campus map, the Hearth letter card, and the heart-event bust. (The wax seals are unchanged: they keep using each pairing's *relational* symbol, so Brendan's seal stays the north star ✦.)

## 2026-06-21 — Reskin spot-check: Campus + night-theme readability

### Changed
- **Campus location cards de-golded.** Every location card was gold-framed with gold titles — gold creep that competed with the Stardust spine. Each card is now banded and titled in **its character's colour** (Marlow rose, Sophia plum, Brendan ink-blue, Diana periwinkle…), matching the Journal; gold is reserved for Stardust again.
- **Character-coloured text is now theme-aware.** The per-character `-ink` hues are tuned for cream paper, so on the dark night surface the darker ones (Sophia, Brendan) went low-contrast. Character-coloured text — Journal titles/subheads/heart-levels and Campus location names — now uses the dark ink by day and the lighter base hue at night, so it stays readable in both. (Day appearance unchanged.)

### Notes
- Spot-checked Campus (Map/Events/Challenges), Settings, the category managers, and the Eat/Time/Habits forms. The Settings "Day starts at" select was already correctly styled (it just renders cream on the day surface); no other rough edges found.

## 2026-06-21 — Softer heart-event backdrop + open letters from the Hearth

### Changed
- **Softer default heart-event backdrop.** The asset-free VN scene no longer uses the dark, saturated per-location colour washes + dither (they read as harsh). It now defaults to a single gentle gradient — warm parchment by day/dusk, a soft muted indigo at night. The location name-card still names the place.

### Added
- **The Hearth "letter" opens the heart event in place.** Tapping **Read** on the waiting-letter card now plays the VN overlay right there, instead of routing you to the Journal to find it.

### Fixed
- An unwritten (placeholder) heart event opened from the Hearth showed "1/0" in the page counter; it now reads "1/1".

## 2026-06-21 — Form input contrast (Ledger + Tasks)

### Changed
- **Form fields are now readable.** Inputs/selects/textareas across the Ledger (expense/meal/time) and Tasks forms were near-invisible after the reskin — pale cream on a near-white card with a faint 1px border and a barely-there placeholder. They now render as proper recessed wells: a clear **2px ink outline** (radius 0), a subtle inset top-left shadow, **legible placeholders** (`ink-soft`), and a **gold focus ring**. Font bumped to 16px (also stops iOS zoom-on-focus). Native date/select chrome follows the day/dusk/night `color-scheme`.

## 2026-06-21 — Self-hosted fonts (offline-ready PWA)

### Changed
- **Pixelify Sans and Silkscreen are now self-hosted** (latin-subset `woff2`, ~28 KB total) instead of loaded from the Google Fonts CDN. They're bundled by Vite and **precached by the service worker**, so the PWA renders with the right type **offline** and no longer flashes the system fallback on cached loads.
- Dropped the Google Fonts `<link>`/`preconnect` from `index.html` and the now-dead Google-Fonts runtime-caching rules from the Workbox config. (Jersey 10 wasn't self-hosted — it's only referenced by the unused wordmark token; we'll bundle it if/when a wordmark ships.)

## 2026-06-21 — Cozy pixel-art reskin, phase 4: the wax Seal

### Added
- **`Seal`** — the per-relationship wax seal: **Ellene's 🐘 + the character's symbol**, pressed into wax in the pairing's relational colour (Brendan's is indigo with the **north star ✦** — his relational mark, not his crown; the others use their own hue + personal symbol 🗝️🌙🩸🪞🕯️). It renders **earned** (vivid wax, embossed) once the relationship is at full bloom (10 heart events), or a **faint impression** before then. Appears as a "Your Seal" block atop each expanded Journal card with a "Seals / Sealed at full bloom" caption.
- The seal symbols + relational wax colours live in `src/data/characterColors.js` (`sealSymbolFor`, `sealWaxFor`, `ELLENE_SYMBOL`).

### Fixed
- The Hearth "letter is waiting" card now wears the **actual** character's colour (band, portrait tile, label) instead of always Marlow's rose — it was surfacing e.g. Brendan's letter in pink.

## 2026-06-21 — Cozy pixel-art reskin, phase 3: the heart-event VN overlay

### Changed
- **The DialogBox** — the heart-event scene is reskinned to the pixel system: a cream (theme-aware) dialog box with hard ink edges, **heart-event prose at 20px/1.6** (the most legible thing on screen), a section-header title, a micro page counter, and a **blinking caret** on the tap-to-continue hint.
- **Speaker tab** — now a cream plate banded in the speaker's colour (the character's hue, or Ellene's gold when she's talking), replacing the amber pill.
- **Asset-free backdrop** — events with no background art now render the design's recipe: a flat per-location **colour wash** (mapped from the character's home location) under a low-contrast **pixel dither**, with a **location name-card** plate top-left. The no-sprite character bust is the portrait emoji on a character-tinted pixel tile (was a glowing round disc).
- Character busts and the MC bust now use hard pixel drop-shadows and `image-rendering: pixelated`; radius 0 throughout.

### Added
- **Close button** — an `✕` plate (top-right) to leave a scene early; previously you could only tap all the way through to exit.
- Shared `src/data/characterColors.js` — the per-character colour triads + per-location washes, now used by both the Journal and the overlay.

## 2026-06-21 — Cozy pixel-art reskin, phase 2: the Journal (Flower + Crest)

### Added
- **`Flower`** — the pressed-flower relationship meter. Petals fill in the character's colour as heart events are collected (goal = 10 per character) around a constant gold center; uncollected petals sit faint behind. Each Journal card shows its flower + an `N/10` caption.
- **`CharacterCrest`** — an asset-free identity tile: the character's colour with a monogram + their symbol, drawn with the pixel bevel. Includes the veiled (not-yet-met) silhouette variant for future use. Replaces the round emoji portrait.
- **Level hearts** — a row of pixel-heart pips under each name showing relationship level out of 10.

### Changed
- **Journal characters** redrawn as cozy-book frames **banded in each character's colour**, with a header band ("The Journal · N/6 blooms"). Heart-event and interaction rows are now hard-edged pixel cards (heart-event rows carry the character's colour as a left band). Pale leads (Diana, Richard) use their `-ink` token so titles stay AA-readable on cream.

### Fixed
- The Hearth "letter is waiting" card no longer collides its label and title on one line (they were inline spans) — now a clean two-line stack.

## 2026-06-20 — Cozy pixel-art reskin, phase 1: tokens, nav IA, Hearth

The first slice of the Design-handoff overhaul — away from dark academia, toward a warm cozy pixel-art storybook (Fields of Mistria / Little Goody Two Shoes). No new art assets; the look rides on tokens + pixel fonts + CSS-drawn chrome.

### Added
- **Hearth** — a new home screen and the app's default tab. A time-of-day greeting ("Good afternoon, Ellene."), an in-world flavor line, a gold-framed **Today's Tally** (meals / habits / tasks + Stardust earned today), and a "letter is waiting" card surfacing your most recently unlocked heart event (taps through to the Journal). Falls back to a quiet empty state when nothing's waiting.
- **Time-of-day theming** — the world palette now tracks the real clock: **day** (cream) → **dusk** (golden-hour) → **night** (deep indigo), set via `data-theme` and refreshed each minute. A "DAY · 14:20" chip sits in the header. The gold Stardust spine and the six character hues stay constant across all three.
- **`StardustStar`** shared pixel-star sprite; **pixel-emoji nav sprites** (cottage, scroll, daisy, flag-tower, seedling) drawn inline on a 16px grid.

### Changed
- **Navigation IA → 5 tabs: Hearth · Ledger · Journal · Campus · Tend.** Added Hearth as the home/default. Tend stays its own tab (habits + tasks); the Ledger stays Spend/Eat/Time; **Wind stays a Journal sub-page** — i.e. we adopted the handoff's Hearth but not its Tend→Ledger merge or its Wind-as-tab promotion (decided 2026-06-20).
- **Design tokens** — `src/App.css` `:root` swapped from the v0.4 dark-academia set to the handoff's `--bk-*` cozy-pixel layer (warm cream paper, soft brown ink, reserved gold, six character triads, location washes). A thin alias layer maps the app's original `--bg/--ink/--accent/…` names onto the new tokens, so every existing screen reskins at once; usages migrate onto `--bk-*` over time. **Radius is now 0 everywhere.**
- **Fonts** → Pixelify Sans (body/headings), Silkscreen (micro-labels), Jersey 10 (wordmark), replacing IM Fell English / Inter / Kalam.
- **Header** reskinned to a pixel top bar (time chip · boxed Stardust counter · settings); **bottom nav** and **segmented sub-tabs** redrawn as hard-edged pixel chrome.

### Notes
- Phase 1 is the foundation + IA + Hearth. The per-component polish (flower meter, character crests, the VN dialog box, wax seals) and font self-hosting are still ahead. Inherited screens inherit the new palette via aliases but haven't each been hand-tuned yet.
- The "letter" button currently routes to the Journal rather than opening the heart event in place — full open-in-place wiring is a follow-up.

## 2026-05-30 — VN heart events: Marlow, Brendan, Sophia

### Added
- **Brendan heart events L1–L6** — the partnership arc through the Masquerade unmasking, in the tap-through VN format. Levels 7–10 stay placeholders (held for interweaving with other character arcs).
- **Sophia heart events L1–L3** — the kitchen-at-midnight kinship arc, from "are you a ghost?" through the courtyard "she's so cool" beat. Levels 4–10 stay placeholders.

### Changed
- **Marlow heart events L2–L7** converted from prose to the VN tap-format (one beat per textbox, `Speaker:` tabs). L1 (which already had sprite directives) and the L8–L10 placeholders are unchanged.

### Fixed
- The heart-event script parser no longer mistakes a narration line with a mid-sentence colon (e.g. "A memory unfurls: …", "Yours is decadent: …") for a `Speaker:` beat. A line now only renders as spoken dialogue when the text after the colon opens with a quotation mark — which is the authoring convention anyway.

### Notes
- Source of truth is Ellene's Obsidian drafts; this just ports the finished VN text into `src/data/heartEvents/`. No new sprite or background art is referenced — these render with the character's emoji portrait fallback (except Marlow L1, whose sprites already shipped).
- Every line of dialogue carries an explicit `Speaker:` tag, so each spoken beat shows a name on the VN tab; bare-quote lines that previously rendered as nameless narration are all tagged now. Re-synced from the vault after Ellene's tagging + typo pass.

## 2026-04-27 — Deleted defaults stay deleted

### Fixed
- Deleting your last time category, habit, or spend category no longer reseeds the app's defaults on next open. The boot-time seed now uses a per-table "ever seeded" flag on `state.app` (`habitsSeeded`, `categoriesSeeded`, `timeCategoriesSeeded`) instead of "is the table empty." Existing installs are backfilled as already-seeded, so reseed never fires for current users either.

## 2026-04-26 — PWA quick-action shortcuts

### Added
- **Long-press shortcuts** on the Android home-screen icon: 📿 Habits, 🖋️ Tasks, 🕯️ Time, plus the existing Quick Log. Each routes via a `?tab=` deep link to the right surface — no native code, pure manifest. (Requires reinstalling the PWA — Android reads the `shortcuts` array at install time, not on update.)
- Three new themed shortcut icons in `public/icons/` matching the burgundy/bronze app-icon skeleton.

### Changed
- **TendView** now accepts an `initialSubPage` prop, mirroring the pattern LedgerView already uses. The Tasks shortcut actually opens Tasks now (previously `?tab=tasks` fell back to the default Habits sub-page).
- Quick Log shortcut URL switches from `?tab=log` to canonical `?tab=spend`. The `log` alias stays in App.jsx so older installs keep working.

## 2026-04-25 — Time Budget feature + The Wind in the Journal

### Added
- **Time Budget**: a new Time sub-tab under Ledger for weekly cap/floor tracking. Caps (e.g. Gaming ≤ 10h/week) deplete a bar left-to-right and cross into a desaturated-red reserve state with a hashed overflow segment when exceeded. Floors (e.g. Sleep ≥ 7h/night, 5/7 nights) use seven per-night pips: gilded when the nightly target is met, faded when there's logged time but it didn't cross.
- Time entries take a category, hours (0.5h increments), date (back-entry supported), and an optional note. Hours are logged retrospectively — no live timer (Forest handles that side).
- **The Wind**: new Journal sub-tab (Journal → Characters / The Wind). Card mirrors the NPC layout — portrait, name, arc-label-as-subtitle, RP value + floor reference, progress bar (-10 floor → +20 visual ceiling), and a "this week: N active categories" line.
- **Weekly resolution**: every Monday, the previous week's caps/floors get tallied. Each hit nudges Wind RP up by 1; each miss pulls it down by 2. Gains require ≥3 active categories that week (losses always count). Wind RP floors at -10. Resolution runs on app init and tab focus, idempotent — `weeklyResolutions` is keyed on weekStart.
- The Wind page shows the most recent resolution expanded with per-category hit/miss verdicts, plus a collapsed history of older weeks.
- Settings → **Manage Time Categories**, seeded with Gaming (cap, 10h/wk), Scrolling (cap, 5h/wk), Sleep (floor, 7h/night × 5 nights).
- **Archive** for both spend and time categories — soft-delete that hides a category from new entries while keeping it attached to its history. Hard delete still wipes both the row and any logs filed under it (with a confirm).

### Changed
- **Ledger tab**: Spend and Eat are no longer separate top-level tabs; they live under a single **Ledger** tab alongside Time. Each sub-tab has Log / Ledger sub-pages. The 4-tab nav (Campus · Journal · Ledger · Tend) replaces the 5-tab one.
- **Eat history** moves out of the inline `showHistory` boolean into a proper Ledger sub-page, matching how Spend already worked. The "View All Meals" button at the bottom of the entry view goes away.
- **Ledger grouping + infinite scroll**: every ledger (Spend, Eat, Time) now groups entries by date with "Today / Yesterday / Thu, Apr 24" headers, and lazy-loads in batches of 50 as you scroll.
- **Category managers** (both spend and time) use long-press on a row to enter the in-place edit form, matching how habits and tasks already work. The form's action row carries Save / Cancel / Archive / Delete instead of having those scattered as inline buttons.
- **Free emoji input** in both category managers — same pattern as habit/task forms. The fixed icon-picker grid is gone.
- **Habit add form**: gains a Daily / Repeatable picker matching the edit form.

### Removed
- **Cloud sync (Firebase) removed entirely.** Brackroot is local-first now — IndexedDB on the device is the source of truth, JSON export/import in Settings is the backup path. Bundle shrinks ~545KB. Side effect: the day-rollover-hour setting persists correctly on app close (was being stripped on every Firestore push because `dayRolloverHour` wasn't in the export shape).
- "Cloud Sync" section in Settings, sign-in flow, and the toast on day-rollover-hour change.

### Schema
- **v8**: tags existing `categories` rows with `kind: 'spend'` and adds `timeCategories`, `timeLogs`, `weeklyResolutions` tables. Extends `state.app` with `windRp` and `lastResolvedWeek`. Migration is additive — no existing data touched. On first install, `lastResolvedWeek` seeds to the current Monday so no phantom retroactive losses fire.

## 2026-04-24 — VN-style sprites + show/hide directives in heart events

### Added
- Heart event overlay now supports per-line sprite swaps via Obsidian-wikilink syntax:
  - `[[SpriteName.png]] Speaker: body` — dialog line that swaps the speaker's sprite.
  - `[[SpriteName.png]]` on its own paragraph — show/change a sprite without a dialog beat.
  - `[[hide Marlow]]` / `[[hide]]` — hide a specific character or clear both slots.
  - `Speaker: body` (no wikilink) and narration paragraphs still work as before.
- MC bust slot — Ellene's sprite appears bottom-left on dialog/show lines that reference an `Ellene*.png` file. Sits flush with the top of the dialog box; speaker tab renders in front of her.
- Non-speaker dim filter — the slot that isn't speaking dims to ~65% brightness when there's a speaker, both full-bright during narration.
- Sprites are sticky (Ren'Py semantics) — once set, they persist across paragraphs until changed or hidden.
- `public/art/characters/*.png` and `public/art/backgrounds/*.png` now use PascalCase filenames to match the authoring vault (e.g. `MarlowSmile.png`, `ElleneThoughtful.png`, `DivinesCommon.png`).
- Mockup preview at `public/mockups/heart-event.html` for iterating on the layout standalone.

### Changed
- `.scene-character` sizing — 90% frame width, natural aspect, bottom: 22% (flush with dialog top). Previously capped at 80% width / 60vh height with a gap above the dialog. Pixelated/crunchy scaling removed; default smoothing restored.
- Back-compat: scripts with no `[[wikilinks]]` still render the emoji portrait fallback like before (existing Marlow Lv 1-7 events unchanged visually).

## 2026-04-23 — Emoji slot in inline add-habit form

### Added
- Inline Add Habit form gains a compact emoji input next to the name field. Defaults to ✨ if left empty; tap to pop the system emoji keyboard. Resets to the default after each successful add.

## 2026-04-23 — Inline add-habit (drop Manage Habits)

### Added
- Inline Add Habit form at the bottom of the Habits list — name input + difficulty picker + Add button. Defaults to Daily + ✨ icon. Long-press the new row afterwards to refine emoji or switch to Repeatable. Mirrors the Add Task pattern.

### Removed
- "Manage Habits" button from the Habits sub-tab.
- `HabitManager.jsx` deleted entirely — long-press-to-edit + inline add cover everything it used to do (add, edit, delete).
- Dead CSS: `.habit-manage-btn`, `.habit-manage-row`, `.icon-picker`, `.icon-option` (the old 24-emoji grid was already replaced by the emoji input).

## 2026-04-23 — Heart event redesign (Tears-of-Themis-style)

### Added
- Heart event overlay paginates by paragraph — one paragraph per "page", tap anywhere to advance, last-page tap closes. Replaces the single-scroll block + "Continue →" button.
- Speaker detection: paragraphs authored as `"Speaker Name: text..."` render with a speaker tab above the top-left corner of the dialog box; narration paragraphs (no prefix) hide the tab entirely. Tab is a clean rounded rectangle (portrait badge + level tag removed — just the name, ToT-flavored).
- Page counter in the top-right of the dialog (`4/21`) and a quiet "Tap to continue ›" / "Tap to close ✓" hint at the bottom-right.
- Inline italic rendering: `*word*` → `<em>` inside paragraph bodies, so prose like `*coping*` and `*nobody's coming.*` reads as intended instead of showing literal asterisks.
- Marlow Lv 1 heart event rewritten into ToT-paginated form with per-paragraph speakers including the "Random guy" → "Marlow" reveal at the moment he tells her his name.

### Changed
- `.scene-dialog` shrunk from 35% of viewport to ~26% min / 45% max to give the character art room to breathe — matches the ToT reference proportions.
- Dropped the `.scene-continue` button + its styles; advance-hint + tap-anywhere replaces it.
- Title (e.g. "Housemates") now shows only on page 1 as a scene-opening label, then steps aside.

## 2026-04-23 — Local-date sweep (UTC → local everywhere)

### Added
- New `localDateString(date?)` helper in `db.js` — formats a Date as `YYYY-MM-DD` using local components (not UTC). This is now the single source of truth for "today" across the app.

### Fixed
- Replaced every use of `new Date().toISOString().split('T')[0]` (17 call sites across 5 files) with `localDateString()`. The old pattern returned UTC date, which flipped a day early in the evening in negative-offset timezones — a latent bug across:
  - `db.js`: `getHabitDayFor`, `getWeekStart`, `getMonthStart`
  - `store.jsx`: expense/meal/interaction dates, habit streak today/yesterday comparison, export JSON filename
  - `HabitChecklist.jsx`: calendar-today check for the "New Day" button
  - `LogExpense.jsx`, `MealTracker.jsx`: date input defaults and reset values
  - `TaskView.jsx` already used a local helper from the previous fix; swapped it to the shared one and deleted the local copy
- Same fix applies to the yesterday computation in `store.jsx` (`Date.now() - 86400000` → local-arithmetic yesterday).

### Migration note
- After this lands, on first load the auto-rollover may stamp `habitDay` back to local-today if the previously-stored value was UTC-today. Any habit logs written during the UTC/local crossover window carry UTC-dated stamps and will no longer match "today" after the fix. For the author's test data this was a one-time re-sync; for real user data the impact is limited to late-evening-written records.

## 2026-04-23 — Scheduled + recurring tasks; bucketed sections

### Added
- Tasks can be scheduled for a specific date (`dueDate`) or set to repeat weekly on a chosen day-of-week pattern (`recurrence: { type: 'weekly', days: [0..6] }`). Modes are mutually exclusive — picking one clears the other.
- `SchedulePicker` component: 3-mode segmented (Anytime / On date / Weekly). "On date" expands a native date input; "Weekly" expands a 7-chip day-of-week selector (S M T W T F S).
- Picker is wired into both the Add Task form and the inline Edit form.
- Tasks now render in four buckets: **Overdue** (one-off, dueDate < today), **Today** (no date, due today, or recurring on today's DOW), **Upcoming** (one-off, due > today, sorted by date — and recurring tasks on non-applicable days, slotted in by their next-occurrence date), **Completed**. Each row shows a schedule chip — `📅 Apr 25` or `🔁 Mo We Fr` (with shorthand for "Daily", "Weekdays", "Weekends").
- Overdue rows get a ruby border + faint red wash so they read as urgent at a glance.
- Recurring tasks created on a non-applicable DOW (e.g., a Mon/Wed/Fri task created on a Thursday) now surface in **Upcoming** instead of vanishing — sorted by their next occurrence date alongside one-off scheduled tasks.

### Changed
- Day rollover: completed *one-off* tasks are still swept (unchanged), but completed *recurring* tasks are no longer deleted — they're re-armed (`completed: false`) when the new day's day-of-week matches their pattern.

### Fixed
- TaskView "today" was being computed via `toISOString().split('T')[0]` (UTC), which mis-classified tasks across the local/UTC date boundary in the evening (e.g., a Friday-only recurring task showing on Thursday at 6:49 PM Mountain, since UTC was already Friday). Now uses local date components.
- Note: the same UTC-date pattern still exists in 5 other places (`store.jsx`, `db.js`, `HabitChecklist.jsx`, `MealTracker.jsx`, `LogExpense.jsx`) — same latent bug, untouched for now. Worth a focused sweep later.

## 2026-04-23 — Long-press to edit (drop pencil buttons)

### Added
- New `useLongPress` hook (`src/hooks/useLongPress.js`) — pointer-based, returns handlers for any row. 500ms threshold, 8px movement cancels (so vertical scrolling doesn't fire long-press), bails when the press starts on an inner button so delete / `+` controls keep their own click semantics. Triggers `navigator.vibrate(15)` for haptic feedback if supported.

### Changed
- Habit + Task rows enter edit mode via long-press instead of a pencil button. Short tap still toggles complete (and increments repeatables via the `+` button as before).
- Extracted `TaskRow`, `DailyHabitRow`, `RepeatableHabitRow` components so each row can attach its own long-press handlers cleanly.
- Added `user-select: none` and `-webkit-touch-callout: none` to row classes to suppress text selection + iOS callout menus during the press.

### Removed
- Pencil edit buttons on every row, plus their associated `.task-edit-btn` / `.habit-edit-btn` CSS — replaced by the long-press affordance.

## 2026-04-23 — Habit editing + emoji input + drop Category

### Added
- Inline edit on habit rows. Pencil button on every row (daily and repeatable) opens a stacked form: name, emoji input, type (Daily / Repeatable), difficulty, Save / Cancel / Delete. Enter saves, Escape cancels.
- Emoji input replaces the fixed 24-icon grid in HabitManager. Centered text input that pops the system emoji keyboard on tap; falls back to ✨ if left empty.

### Changed
- Daily-habit row wrapper changed from `<button>` to a `<div role="button">` so nested controls (pencil, edit form) are valid markup. Tap-to-toggle behavior unchanged.

### Removed
- Category field from the Habit add/edit form and the Manage Habits row label. Existing habits keep their `category` field on disk (harmless), but the UI no longer surfaces it. Category remains in use for expenses.

## 2026-04-23 — Task editing

### Added
- Inline edit on active task rows. Pencil button next to the trash opens the row into an edit form (full-width text input, difficulty picker, Save / Cancel). Enter saves, Escape cancels.
- `updateTask(id, updates)` store action.

### Notes
- Only active (uncompleted) tasks can be edited. Editing a completed task didn't have a meaningful use case; if needed later, the same pattern extends trivially.

## 2026-04-23 — Habit + Task difficulty tiers

### Added
- Difficulty tiers for habits and tasks: Easy (5 ✨), Medium (10 ✨), Hard (20 ✨). Same value at the same tier whether it's a habit or a task — symmetric earning economy.
- Difficulty picker (segmented Easy / Medium / Hard buttons with the tier's Stardust value beneath each label) in:
  - Add Task form
  - Add / Edit Habit form (HabitManager)
- New store exports: `DIFFICULTY_LEVELS`, `stardustForDifficulty(d)`.

### Changed
- `addHabit`, `addTask` now accept an optional `difficulty` argument (defaults to `'medium'`).
- `toggleHabit`, `completeTask`, `uncheckTask` award/refund based on the row's stored difficulty.
- HabitChecklist row, TaskView row meta, and the Manage Habits list reflect the row's difficulty value (e.g. a Hard daily habit shows `20 ✨` instead of the old flat `10`). Repeatable habits scale the per-tap value.
- Existing habit + task records (no `difficulty` field) read as Medium implicitly, so no migration runs and no values shift on day one.

## 2026-04-23 — Settings as overlay, tap-to-toggle tasks

### Added
- Tap-anywhere-on-row to toggle a task between completed and uncompleted (was: only the small checkbox was tappable).
- `uncheckTask` store action — refunds the 10 ✨ earned when a task gets unchecked, mirror of `completeTask`.

### Changed
- Settings is now a gear-toggle: tapping the gear in the top-right opens Settings; tapping it again closes back to the previous tab. The "← Back" button is gone.

## 2026-04-23 — Day rollover, task sweep, meal source tiers

### Added
- Configurable day-rollover hour. New "Day & Rollover" section in Settings with an hour-of-day picker (Midnight … 11:00 PM). Anything before the configured hour counts as the previous day.
- Auto-rollover: on app load and on tab focus, the app checks whether the configured hour has passed since `habitDay` was stamped, and rolls automatically — manual "New Day" button still works as a force-roll.
- Meal source Stardust now scales by source: home-cooked 25, groceries/prepped 18, dining out 12, delivery 8 (was: 25 for home-cooked, flat 15 for everything else). `stardustForMealSource()` helper exported from the store as the single source of truth.

### Changed
- Day rollover (manual or automatic) now also sweeps the completed-task pile. Replaces the manual "Clear" button.

### Removed
- "Clear" button from the Tasks completed section, and the underlying `clearCompletedTasks` store action — both replaced by the rollover sweep. (The old action also had a latent bug: its `where('completed').equals(1)` filter never matched the boolean `true` values stored on task rows, so it had been a no-op.)

## 2026-04-23 — Brackroot Tokens v0.4

### Added
- Design tokens v0.4 as the canonical variable layer in `src/App.css`: `--ink` / `--bg` / `--accent` scales, `--accent-glow` + `--accent-wash`, type scale (`--t-xs` → `--t-2xl`), spacing scale (`--s-1` → `--s-7`), `--r-sm`/`--r`/`--r-lg`/`--r-pill`, `--shadow-card`/`--shadow-glow`/`--shadow-modal`, and hero-only `--paper` / `--paper-hero` grains.
- Three-family type system wired in `index.html`: IM Fell English (display), Inter (body), Kalam (hand-written narration). Replaces Cormorant Garamond + Nunito.
- Legacy aliases (`--bg-deep`, `--text-cream`, `--accent-amber`, etc.) remap to the new tokens so existing component CSS still resolves while the repaint is incremental.

### Changed
- Header gradient → hairline divider. No gradient bands across surfaces ("texture is a spice, not a background"); gradients remain only on primary buttons and progress fills as spec'd.
- Stardust pill restyled to `--accent-wash` + 1px `--accent-glow` border + gold text, per the hi-fi spec.
- Nav tab bar shifted to `--bg-2` with `--accent-2` active color and an amber-glow drop-shadow on the active icon.
- Section titles use `--font-display` at `--t-lg` with a `--ink-5` hairline instead of a bold lantern color on a warm border.

### Notes
- Design source: Claude Design handoff bundle (`Brackroot Tokens.html`, `tokens.json` v0.4.0).

### Added — follow-ups
- Tend tab now has a Habits/Tasks segmented sub-nav (same pattern as Campus's Map/Events/Challenges). Subnav CSS generalized to `.subnav`/`.subnav-btn`; `.campus-subnav` classes kept as aliases.

### Fixed — follow-ups
- Event-details modal Replay/Close buttons are now the same height and stack with a 10px gap (was: Replay full-size amber, Close cramped against it with a smaller font).

## 2026-04-19

### Added
- Heart events now render as a visual-novel-style scene: background image + character portrait layered behind a dialog box that takes up the bottom third of the screen, with a speaker tab carrying the character's name, portrait icon, and level.
- Asset pipeline at `public/art/` — drop WebP files to populate scenes:
  - `public/art/characters/<id>.webp` — one portrait per character
  - `public/art/backgrounds/<key>.webp` — keyed backgrounds, referenced by individual heart events
- Heart event data can be a plain string (text only) or an object `{ text, background }` to associate a background key. Existing entries stay strings; upgrade per-scene when art lands.
- Graceful fallbacks throughout: missing character art → circular emoji badge; missing background → cozy gradient; missing text → visible `[to be written]` placeholder.

### Changed
- Richard's default location is now The Gardens (was The Atrium).
- Tasks no longer carry a category. The Add Task form is now just a text input; existing task records keep their orphaned category field but it's ignored.

### Fixed
- Expense Stardust reverted to a flat 10, regardless of amount. Tying earning to the dollar value broke the relationship economy — a single $500 expense could nearly level a character. Logging remains unchanged; only the Stardust math.

## 2026-04-18 — Theme Overhaul Phase 2: characters, interactions, heart events

### Added
- Seven-character roster seeded on first boot: Marlow, Brendan, Diana, Peter, Richard, Sophia, and The Wind
- Campus tab with three sub-pages: Map, Events, Challenges
- Map displays unlocked characters' locations (The Courtyard, Kitchens, SGC Office, Library, Dueling Grounds, Atrium) — each card leads with the location name; occupant, title, and level are secondary
- Interaction modal with three tiers: Chat (25 ✨, +5 RP, Lv 1+), Hang Out (100 ✨, +15 RP, Lv 4+), Bond (300 ✨, +40 RP, Lv 7+)
- One interaction per character per calendar day (daily limit)
- Randomized line pools per character per (level-bracket × tier); placeholder `[to be written]` strings shown where content is pending
- Relationship level progression with RP thresholds (30, 40, 60, 80, 120, 160, 220, 300, 400 for levels 1→10)
- Full-screen visual-novel-style heart event overlay with character portrait, level tag, title, and multi-paragraph narrative
- Heart events fire automatically on level-up and on character-unlock (the unlock event IS the Level 1 heart event)
- Journal tab archives unlocked characters with title, level, progress bar, recent interactions, and replayable heart events
- Narrative Events page with five character-unlock events (Wander Divines at Night, Raid the Kitchen, Plan the Autumn Masquerade, Launch the Dueling Reform Project, Establish SGC-Ledger Liaison) and gate logic (Stardust cost + character-level / event / challenge prerequisites)
- Challenges page placeholder (Phase 4)
- Marlow content: full Level 1–7 heart events from Ellene's drafts, Chat (Lv 1–3 and Lv 4–6) and Hang Out (Lv 4–6) line pools
- Other five characters: stubbed line pools and heart events, filled when Ellene writes them

### Changed
- Dexie schema v7 adds `characters`, `interactions`, `events`, `challenges`, and `heartEvents` tables
- `importAllData` re-seeds characters and reconciles purchased unlock events after legacy imports that predate the character system

### Fixed
- Characters table left empty after signing in with pre-character-system cloud data, silently breaking event purchases (heart event fired but Marlow never flipped to unlocked)

## 2026-04-18 — Theme Overhaul Phase 1: unified Stardust

### Added
- Stardust ✨ as the single unified currency, replacing per-category Silver pools
- Tend tab composing Habits and Tasks into one surface
- Settings gear in the header hosting Export/Import/Reset, Cloud Sync, and Category Manager
- Dexie schema v6 adds empty `characters`, `interactions`, `events`, and `challenges` tables awaiting Phase 2

### Changed
- Navigation reduced from 6 tabs to 5: Campus, Journal, Spend, Eat, Tend (Campus and Journal land as placeholders in this phase)
- `silver` → `stardust`, `silverEarned` → `stardustEarned`, `buildingTree` → `category` across the codebase
- Expense Stardust is now a flat `10 + floor(amount)`; no budget multiplier
- Import path migrates pre-v6 data by preserving logs (expenses, meals, habits, tasks) while resetting currency to 0

### Removed
- 48-building campus system (`CampusView`, `BuildingModal`, building lore in categories)
- Budget module (`BudgetView`, `setBudget`, 2× Silver multiplier, Term Honours banner)
- Per-category Silver pools and building unlock mechanics

## 2026-03-25

### Added
- Firebase cloud sync — sign in with Google to sync data across devices
- Cloud Sync section in the Budgets tab with sign in/out and Sync Now
- Uses same Firebase project as Melody's Medicines
- Offline support via Firestore persistence
- Debounced cloud writes (2s) after every data mutation

### Changed
- Moved to its own repo (previously part of Melody's Medicines repo)
- Import now pushes to Firestore before reloading

## 2026-03-20

### Added
- Monthly and weekly budgets per spending category
- Category manager: add, edit, reorder, and delete custom categories
- Budget progress bars on the Campus and Spend views

## Initial Release

### Features
- Dark academia campus theme with 11 spending categories and 4-tier buildings
- Silver currency earned from logging expenses, habits, and meals
- Expense tracking with category assignment and daily/weekly/monthly ledger
- Habit checklist with daily (checkbox) and repeatable (counter) types
- Habit streaks and Full Day bonus (20 silver when all three areas have activity)
- Meal tracker with source types (home cooked, prepped, delivery, dining out)
- Weekly meal streak bonus (50 silver for 7 consecutive days)
- Campus view showing building unlock progress per category
- Budget-aware silver: 2x silver when spending is under budget
- Import/export save data as JSON
- PWA support (installable, works offline)
- IndexedDB storage via Dexie with schema migrations
