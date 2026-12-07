package com.thevfp.brackroot;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

/**
 * The widget's own copy of today's habits. The app sends it (HabitWidgetPlugin.sync); a tap on the
 * widget marks a habit here at once and puts the tap in a queue, and the app files the queue (logs
 * the habit, pays the Stardust) the next time it opens.
 */
final class HabitStore {
    private static final String PREFS = "brackroot.widget";

    private static SharedPreferences p(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONArray arr(Context c, String key) {
        try { return new JSONArray(p(c).getString(key, "[]")); } catch (Exception e) { return new JSONArray(); }
    }

    private static JSONObject obj(Context c, String key) {
        try { return new JSONObject(p(c).getString(key, "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    /** The app's "today": the calendar day, except that before the rollover hour it is still yesterday. */
    static String today(Context c) {
        Calendar now = Calendar.getInstance();
        if (now.get(Calendar.HOUR_OF_DAY) < p(c).getInt("rollover", 0)) now.add(Calendar.DAY_OF_YEAR, -1);
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(now.getTime());
    }

    /** A new day wipes the ticks. Taps still waiting in the queue keep the day they were made on. */
    private static void ensureDay(Context c) {
        String t = today(c);
        if (!t.equals(p(c).getString("day", ""))) {
            p(c).edit().putString("day", t).putString("done", "{}").apply();
        }
    }

    static JSONArray habits(Context c) { return arr(c, "habits"); }

    static JSONObject done(Context c) { ensureDay(c); return obj(c, "done"); }

    static boolean hasQueue(Context c) { return arr(c, "queue").length() > 0; }

    /** From the app: the habit list, the rollover hour, and what is already logged for its today. */
    static void sync(Context c, String json) {
        try {
            JSONObject in = new JSONObject(json);
            JSONObject done = in.optJSONObject("done");
            if (done == null) done = new JSONObject();
            SharedPreferences.Editor e = p(c).edit()
                .putString("habits", in.optJSONArray("habits") == null ? "[]" : in.optJSONArray("habits").toString())
                .putInt("rollover", in.optInt("rollover", 0));
            e.apply();
            String t = today(c);
            if (t.equals(in.optString("day"))) {
                // taps the app has not filed yet stay on top of what it knows
                JSONArray q = arr(c, "queue");
                for (int i = 0; i < q.length(); i++) {
                    JSONObject it = q.optJSONObject(i);
                    if (it == null || !t.equals(it.optString("day"))) continue;
                    String id = String.valueOf(it.optLong("habitId"));
                    done.put(id, done.optInt(id) + 1);
                }
                p(c).edit().putString("day", t).putString("done", done.toString()).apply();
            } else {
                ensureDay(c);
            }
        } catch (Exception ignored) { }
    }

    /**
     * A tap. A daily habit ticks; tapping it again unticks it only while the tick is still in the
     * queue (the app has not paid for it yet). A repeatable habit counts up.
     */
    static void tap(Context c, long habitId) {
        try {
            ensureDay(c);
            String t = today(c), id = String.valueOf(habitId);
            JSONObject done = obj(c, "done");
            JSONArray q = arr(c, "queue");
            boolean repeatable = false;
            JSONArray hs = habits(c);
            for (int i = 0; i < hs.length(); i++) {
                JSONObject h = hs.optJSONObject(i);
                if (h != null && h.optLong("id") == habitId) repeatable = "repeatable".equals(h.optString("type"));
            }
            if (!repeatable && done.optInt(id) > 0) {
                JSONArray keep = new JSONArray();
                boolean removed = false;
                for (int i = 0; i < q.length(); i++) {
                    JSONObject it = q.optJSONObject(i);
                    if (!removed && it != null && it.optLong("habitId") == habitId && t.equals(it.optString("day"))) { removed = true; continue; }
                    keep.put(it);
                }
                if (!removed) return;            // already filed by the app: undo it there
                done.remove(id);
                q = keep;
            } else {
                done.put(id, done.optInt(id) + 1);
                q.put(new JSONObject().put("habitId", habitId).put("day", t).put("ts", System.currentTimeMillis()));
            }
            p(c).edit().putString("done", done.toString()).putString("queue", q.toString()).apply();
        } catch (Exception ignored) { }
    }

    /** The app collects the taps it has not seen. */
    static String takeQueue(Context c) {
        String q = p(c).getString("queue", "[]");
        p(c).edit().putString("queue", "[]").apply();
        return q;
    }
}
