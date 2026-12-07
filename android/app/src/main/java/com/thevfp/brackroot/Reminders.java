package com.thevfp.brackroot;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * Nudges, fired by the phone itself. The app hands over a schedule (the daily log, and any habit
 * with a reminder time); an alarm posts each one as a notification, and it then waits on the
 * Hearth as "open" until it is answered: Did it, Later (an hour's snooze) or Skip. One that is
 * still open when its next turn comes round is written down as ignored.
 *
 * Alarms are exact where the phone allows it (USE_EXACT_ALARM, Android 13+). They are set again after a
 * restart of the phone, an update of the app, and a change of clock or time zone.
 */
public class Reminders extends BroadcastReceiver {
    private static final String PREFS = "brackroot.reminders", CHANNEL = "nudges";
    static final String FIRE = "com.thevfp.brackroot.NUDGE_FIRE", ANSWER = "com.thevfp.brackroot.NUDGE_ANSWER";
    private static final long HOUR = 60 * 60 * 1000L;

    private static SharedPreferences p(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
    private static JSONArray arr(Context c, String k) {
        try { return new JSONArray(p(c).getString(k, "[]")); } catch (Exception e) { return new JSONArray(); }
    }
    private static void put(Context c, String k, JSONArray a) { p(c).edit().putString(k, a.toString()).apply(); }

    static boolean enabled(Context c) { return p(c).getBoolean("enabled", false); }

    // ---- the schedule -------------------------------------------------------------------------

    /** Replace the schedule and set the alarms. items: [{id, kind, label, time:"HH:MM", url}] */
    static void set(Context c, boolean enabled, String itemsJson) {
        cancelAll(c);
        JSONArray items;
        try { items = new JSONArray(itemsJson == null ? "[]" : itemsJson); } catch (Exception e) { items = new JSONArray(); }
        p(c).edit().putBoolean("enabled", enabled).putString("items", items.toString()).apply();
        if (!enabled) { put(c, "open", new JSONArray()); return; }
        // drop open nudges whose item no longer exists
        JSONArray open = arr(c, "open"), keep = new JSONArray();
        for (int i = 0; i < open.length(); i++) {
            JSONObject o = open.optJSONObject(i);
            if (o != null && ("test".equals(o.optString("kind")) || find(items, o.optString("itemId")) != null)) keep.put(o);
        }
        put(c, "open", keep);
        scheduleAll(c);
    }

    private static JSONObject find(JSONArray items, String id) {
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it != null && id.equals(it.optString("id"))) return it;
        }
        return null;
    }

    private static PendingIntent alarm(Context c, String itemId, int flags) {
        Intent i = new Intent(c, Reminders.class).setAction(FIRE).putExtra("itemId", itemId);
        i.setData(android.net.Uri.parse("brackroot://nudge/" + itemId));     // one alarm per item
        return PendingIntent.getBroadcast(c, 0, i, flags | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancelAll(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        JSONArray items = arr(c, "items");
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null) continue;
            PendingIntent pi = alarm(c, it.optString("id"), PendingIntent.FLAG_NO_CREATE);
            if (pi != null) { am.cancel(pi); pi.cancel(); }
        }
    }

    static void scheduleAll(Context c) {
        if (!enabled(c)) return;
        JSONArray items = arr(c, "items");
        for (int i = 0; i < items.length(); i++) {
            JSONObject it = items.optJSONObject(i);
            if (it != null) scheduleAt(c, it.optString("id"), nextTime(it.optString("time")));
        }
    }

    private static void scheduleAt(Context c, String itemId, long when) {
        if (when <= 0) return;
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        ring(am, when, alarm(c, itemId, PendingIntent.FLAG_UPDATE_CURRENT));
    }

    /** On the minute where the phone allows exact alarms; otherwise Android may hold it for up to an hour. */
    private static void ring(AlarmManager am, long when, PendingIntent pi) {
        try {
            if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi); return; }
        } catch (SecurityException ignored) { }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, when, pi);
    }

    /** The next HH:MM from now, today or tomorrow. */
    private static long nextTime(String hhmm) {
        try {
            String[] t = hhmm.split(":");
            Calendar cal = Calendar.getInstance();
            cal.set(Calendar.HOUR_OF_DAY, Integer.parseInt(t[0]));
            cal.set(Calendar.MINUTE, Integer.parseInt(t[1]));
            cal.set(Calendar.SECOND, 0); cal.set(Calendar.MILLISECOND, 0);
            if (cal.getTimeInMillis() <= System.currentTimeMillis() + 5000) cal.add(Calendar.DAY_OF_YEAR, 1);
            return cal.getTimeInMillis();
        } catch (Exception e) { return 0; }
    }

    // ---- firing and answering -----------------------------------------------------------------

    @Override
    public void onReceive(Context c, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            scheduleAll(c);
            HabitWidget.refreshAll(c);
            return;
        }
        if (FIRE.equals(action)) {
            String itemId = intent.getStringExtra("itemId");
            JSONObject it = find(arr(c, "items"), itemId == null ? "" : itemId);
            boolean snoozed = intent.getBooleanExtra("snoozed", false);
            if (it != null && enabled(c)) {
                fire(c, it, snoozed);
                if (!snoozed) scheduleAt(c, itemId, nextTime(it.optString("time")));
            }
            return;
        }
        if (ANSWER.equals(action)) {
            answer(c, intent.getStringExtra("nudgeId"), intent.getStringExtra("answer"));
            HabitWidget.refreshAll(c);
        }
    }

    private static long habitIdOf(JSONObject o) {
        String id = o.optString("itemId");
        try { return id.startsWith("habit-") ? Long.parseLong(id.substring(6)) : -1; } catch (Exception e) { return -1; }
    }

    private static void fire(Context c, JSONObject it, boolean snoozed) {
        try {
            String itemId = it.optString("id");
            long now = System.currentTimeMillis();
            JSONArray open = arr(c, "open"), keep = new JSONArray();
            JSONObject mine = null;
            for (int i = 0; i < open.length(); i++) {
                JSONObject o = open.optJSONObject(i);
                if (o == null) continue;
                if (itemId.equals(o.optString("itemId"))) {
                    if (snoozed) { mine = o; continue; }
                    log(c, o, "ignored", now);                  // its next turn came and it was never answered
                    continue;
                }
                keep.put(o);
            }
            if (snoozed && mine == null) { put(c, "open", keep); return; }   // answered during the snooze
            // a habit already kept today needs no nudge
            long hid = habitIdOf(new JSONObject().put("itemId", itemId));
            if (hid >= 0 && HabitStore.done(c).optInt(String.valueOf(hid)) > 0) { put(c, "open", keep); return; }
            if (mine == null) {
                mine = new JSONObject().put("nudgeId", itemId + "@" + now).put("itemId", itemId)
                    .put("kind", it.optString("kind")).put("label", it.optString("label"))
                    .put("url", it.optString("url")).put("firedAt", now).put("laterCount", 0);
            }
            mine.put("snoozeUntil", 0);
            keep.put(mine);
            put(c, "open", keep);
            post(c, mine);
        } catch (Exception ignored) { }
    }

    /** A notification with its three answers. Tapping the body opens Brackroot on the right page. */
    private static void post(Context c, JSONObject o) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "Nudges", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("The daily log and habit reminders");
            nm.createNotificationChannel(ch);
        }
        String nudgeId = o.optString("nudgeId");
        int nid = o.optString("itemId").hashCode();
        Intent open = new Intent(c, MainActivity.class).putExtra("route", o.optString("url"))
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.setData(android.net.Uri.parse("brackroot://open/" + nudgeId));
        Notification.Builder b = (Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, CHANNEL) : new Notification.Builder(c))
            .setSmallIcon(R.drawable.ic_stat_star)
            .setColor(0xFF41396E)
            .setContentTitle("habit".equals(o.optString("kind")) ? "A habit is waiting" : "daily".equals(o.optString("kind")) ? "The Hearth is waiting" : "Brackroot")
            .setContentText(o.optString("label"))
            .setAutoCancel(true)
            .setContentIntent(PendingIntent.getActivity(c, nid, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        String[][] acts = { { "did", "Did it" }, { "later", "Later" }, { "skip", "Skip" } };
        for (int i = 0; i < acts.length; i++) {
            Intent a = new Intent(c, Reminders.class).setAction(ANSWER).putExtra("nudgeId", nudgeId).putExtra("answer", acts[i][0]);
            a.setData(android.net.Uri.parse("brackroot://answer/" + nudgeId + "/" + acts[i][0]));
            b.addAction(new Notification.Action.Builder(null, acts[i][1],
                PendingIntent.getBroadcast(c, 0, a, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)).build());
        }
        try { nm.notify(nid, b.build()); } catch (SecurityException ignored) { }
    }

    /** did | later | skip | opened. "Did it" on a habit also keeps the habit, as a widget tap would. */
    static void answer(Context c, String nudgeId, String answer) {
        if (nudgeId == null || answer == null) return;
        try {
            long now = System.currentTimeMillis();
            JSONArray open = arr(c, "open"), keep = new JSONArray();
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            for (int i = 0; i < open.length(); i++) {
                JSONObject o = open.optJSONObject(i);
                if (o == null) continue;
                if (!nudgeId.equals(o.optString("nudgeId"))) { keep.put(o); continue; }
                int nid = o.optString("itemId").hashCode();
                if ("opened".equals(answer)) { o.put("openedAt", now); keep.put(o); continue; }
                nm.cancel(nid);
                if ("later".equals(answer)) {
                    o.put("laterCount", o.optInt("laterCount") + 1).put("snoozeUntil", now + HOUR);
                    keep.put(o);
                    Intent i2 = new Intent(c, Reminders.class).setAction(FIRE).putExtra("itemId", o.optString("itemId")).putExtra("snoozed", true);
                    i2.setData(android.net.Uri.parse("brackroot://snooze/" + o.optString("itemId")));
                    ring((AlarmManager) c.getSystemService(Context.ALARM_SERVICE), now + HOUR,
                        PendingIntent.getBroadcast(c, 0, i2, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                    continue;
                }
                if ("did".equals(answer)) {
                    long hid = habitIdOf(o);
                    if (hid >= 0 && HabitStore.done(c).optInt(String.valueOf(hid)) == 0) HabitStore.tap(c, hid);
                }
                log(c, o, answer, now);
            }
            put(c, "open", keep);
        } catch (Exception ignored) { }
    }

    private static void log(Context c, JSONObject o, String answer, long now) {
        try {
            JSONArray log = arr(c, "log");
            log.put(new JSONObject().put("nudgeId", o.optString("nudgeId")).put("kind", o.optString("kind"))
                .put("label", o.optString("label")).put("firedAt", o.optLong("firedAt"))
                .put("answer", answer).put("answeredAt", now).put("laterCount", o.optInt("laterCount")));
            JSONArray trimmed = new JSONArray();
            for (int i = Math.max(0, log.length() - 300); i < log.length(); i++) trimmed.put(log.opt(i));
            put(c, "log", trimmed);
        } catch (Exception ignored) { }
    }

    /** What the Hearth shows: the open nudges and the record. A habit kept since closes its nudge. */
    static JSONObject state(Context c) {
        JSONObject out = new JSONObject();
        try {
            long now = System.currentTimeMillis();
            JSONArray open = arr(c, "open"), keep = new JSONArray();
            JSONObject done = HabitStore.done(c);
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            for (int i = 0; i < open.length(); i++) {
                JSONObject o = open.optJSONObject(i);
                if (o == null) continue;
                long hid = habitIdOf(o);
                if (hid >= 0 && done.optInt(String.valueOf(hid)) > 0) { nm.cancel(o.optString("itemId").hashCode()); log(c, o, "did", now); continue; }
                keep.put(o);
            }
            put(c, "open", keep);
            out.put("open", keep).put("log", arr(c, "log")).put("enabled", enabled(c));
        } catch (Exception ignored) { }
        return out;
    }

    static void test(Context c) {
        try {
            long now = System.currentTimeMillis();
            JSONObject o = new JSONObject().put("nudgeId", "test@" + now).put("itemId", "test").put("kind", "test")
                .put("label", "A test nudge from Brackroot.").put("url", "./?tab=hearth").put("firedAt", now).put("laterCount", 0);
            JSONArray open = arr(c, "open"); open.put(o); put(c, "open", open);
            post(c, o);
        } catch (Exception ignored) { }
    }
}
