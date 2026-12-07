package com.thevfp.brackroot;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.StrikethroughSpan;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Today's habits on the home screen. Tap one to keep it; tap the heading to open Brackroot. */
public class HabitWidget extends AppWidgetProvider {
    static final String TAP = "com.thevfp.brackroot.HABIT_TAP", HABIT = "habitId";
    private static final int INK = Color.parseColor("#2E2A4F"), SOFT = Color.parseColor("#8C84A8");

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        for (int id : ids) m.updateAppWidget(id, build(c, id));
        m.notifyAppWidgetViewDataChanged(ids, R.id.list);
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        if (TAP.equals(intent.getAction())) {
            long id = intent.getLongExtra(HABIT, -1);
            if (id >= 0) HabitStore.tap(c, id);
            refreshAll(c);
            return;
        }
        super.onReceive(c, intent);
    }

    static RemoteViews row(Context c, JSONObject h, JSONObject done) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_habit_row);
        long id = h.optLong("id");
        int n = done.optInt(String.valueOf(id));
        boolean repeatable = "repeatable".equals(h.optString("type"));
        boolean kept = n > 0;
        String name = (h.optString("icon").isEmpty() ? "" : h.optString("icon") + "  ") + h.optString("name");
        SpannableStringBuilder text = new SpannableStringBuilder(name);
        if (kept && !repeatable) text.setSpan(new StrikethroughSpan(), 0, text.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        v.setTextViewText(R.id.name, text);
        v.setTextColor(R.id.name, kept && !repeatable ? SOFT : INK);
        v.setImageViewResource(R.id.mark, kept ? R.drawable.widget_star_on : R.drawable.widget_star_off);
        v.setTextViewText(R.id.count, repeatable && n > 0 ? "×" + n : "");
        v.setOnClickFillInIntent(R.id.row, new Intent().putExtra(HABIT, id));
        return v;
    }

    static RemoteViews build(Context c, int widgetId) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_habits);
        JSONArray hs = HabitStore.habits(c);
        JSONObject done = HabitStore.done(c);
        int daily = 0, kept = 0;
        for (int i = 0; i < hs.length(); i++) {
            JSONObject h = hs.optJSONObject(i);
            if (h == null || "repeatable".equals(h.optString("type"))) continue;
            daily++;
            if (done.optInt(String.valueOf(h.optLong("id"))) > 0) kept++;
        }
        String day = new SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(new Date());
        v.setTextViewText(R.id.head, day.toUpperCase(Locale.getDefault()));
        v.setTextViewText(R.id.tally, daily == 0 ? "" : kept + " / " + daily);
        v.setTextViewText(R.id.empty, hs.length() == 0 ? "Open Brackroot to bring your habits here." : "");

        if (android.os.Build.VERSION.SDK_INT >= 31) {
            // Android 12+: hand the launcher the rows directly, so no service has to be bound
            RemoteViews.RemoteCollectionItems.Builder b = new RemoteViews.RemoteCollectionItems.Builder()
                .setHasStableIds(true).setViewTypeCount(1);
            for (int i = 0; i < hs.length(); i++) {
                JSONObject h = hs.optJSONObject(i);
                if (h != null) b.addItem(h.optLong("id"), row(c, h, done));
            }
            v.setRemoteAdapter(R.id.list, b.build());
        } else {
            Intent svc = new Intent(c, Rows.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            svc.setData(Uri.parse(svc.toUri(Intent.URI_INTENT_SCHEME)));
            v.setRemoteAdapter(R.id.list, svc);
        }
        v.setEmptyView(R.id.list, R.id.empty);

        Intent tap = new Intent(c, HabitWidget.class).setAction(TAP);
        v.setPendingIntentTemplate(R.id.list, PendingIntent.getBroadcast(c, 200 + widgetId, tap,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE));

        PendingIntent open = PendingIntent.getActivity(c, 0,
            new Intent(c, MainActivity.class).putExtra("route", "./?tab=habits").setData(Uri.parse("brackroot://open/widget")),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.headrow, open);
        v.setOnClickPendingIntent(R.id.empty, open);
        return v;
    }

    static void refreshAll(Context ctx) {
        Context c = ctx.getApplicationContext();
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, HabitWidget.class));
        if (ids.length == 0) return;
        for (int id : ids) m.updateAppWidget(id, build(c, id));
        m.notifyAppWidgetViewDataChanged(ids, R.id.list);
    }

    /** Rows for Android 11 and older, which still bind a service for a widget list. */
    public static class Rows extends RemoteViewsService {
        @Override
        public RemoteViewsFactory onGetViewFactory(Intent intent) {
            final Context c = getApplicationContext();
            return new RemoteViewsFactory() {
                private JSONArray hs = new JSONArray();
                private JSONObject done = new JSONObject();
                @Override public void onCreate() { }
                @Override public void onDestroy() { }
                @Override public void onDataSetChanged() { hs = HabitStore.habits(c); done = HabitStore.done(c); }
                @Override public int getCount() { return hs.length(); }
                @Override public RemoteViews getViewAt(int i) { JSONObject h = hs.optJSONObject(i); return h == null ? null : row(c, h, done); }
                @Override public RemoteViews getLoadingView() { return null; }
                @Override public int getViewTypeCount() { return 1; }
                @Override public long getItemId(int i) { JSONObject h = hs.optJSONObject(i); return h == null ? i : h.optLong("id"); }
                @Override public boolean hasStableIds() { return true; }
            };
        }
    }
}
