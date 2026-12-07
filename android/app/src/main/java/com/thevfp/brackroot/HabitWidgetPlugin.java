package com.thevfp.brackroot;

import android.Manifest;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** The app's side of the phone: the habit widget, the nudges, and where a notification wanted to land. */
@CapacitorPlugin(name = "Brackroot", permissions = {
    @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
})
public class HabitWidgetPlugin extends Plugin {

    // ---- widget ----
    @PluginMethod
    public void sync(PluginCall call) {
        String json = call.getString("json");
        if (json == null) { call.reject("nothing to sync"); return; }
        HabitStore.sync(getContext(), json);
        HabitWidget.refreshAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void takeQueue(PluginCall call) {
        JSObject r = new JSObject();
        r.put("queue", HabitStore.takeQueue(getContext()));
        call.resolve(r);
    }

    // ---- nudges ----
    private boolean mayNotify() {
        return Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED;
    }

    private JSObject state() {
        JSObject r = new JSObject();
        r.put("json", Reminders.state(getContext()).toString());
        r.put("permission", mayNotify() ? "granted" : "denied");
        return r;
    }

    /** { enabled, items: json, ask } - with ask, the notification permission is requested first. */
    @PluginMethod
    public void setReminders(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (enabled && Boolean.TRUE.equals(call.getBoolean("ask", false)) && !mayNotify()) {
            requestPermissionForAlias("notifications", call, "afterAsk");
            return;
        }
        Reminders.set(getContext(), enabled, call.getString("items", "[]"));
        call.resolve(state());
    }

    @PermissionCallback
    private void afterAsk(PluginCall call) {
        if (!mayNotify()) { call.reject("Notifications are blocked for Brackroot in the phone's settings."); return; }
        Reminders.set(getContext(), true, call.getString("items", "[]"));
        call.resolve(state());
    }

    @PluginMethod
    public void reminderState(PluginCall call) { call.resolve(state()); }

    @PluginMethod
    public void answerReminder(PluginCall call) {
        Reminders.answer(getContext(), call.getString("nudgeId"), call.getString("answer"));
        HabitWidget.refreshAll(getContext());
        call.resolve(state());
    }

    @PluginMethod
    public void testReminder(PluginCall call) {
        if (!mayNotify()) { call.reject("Notifications are blocked for Brackroot in the phone's settings."); return; }
        Reminders.test(getContext());
        call.resolve(state());
    }

    // ---- backups: a WebView cannot download a file, so the export goes to the share sheet ----
    @PluginMethod
    public void shareBackup(PluginCall call) {
        String name = call.getString("name", "brackroot-tracker.json");
        String json = call.getString("json");
        if (json == null) { call.reject("nothing to save"); return; }
        try {
            java.io.File dir = new java.io.File(getContext().getCacheDir(), "backups");
            dir.mkdirs();
            java.io.File f = new java.io.File(dir, name.replaceAll("[^A-Za-z0-9._-]", "_"));
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(f)) { out.write(json.getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
            android.net.Uri uri = androidx.core.content.FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            android.content.Intent send = new android.content.Intent(android.content.Intent.ACTION_SEND)
                .setType("application/json")
                .putExtra(android.content.Intent.EXTRA_STREAM, uri)
                .putExtra(android.content.Intent.EXTRA_SUBJECT, name)
                .addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(android.content.Intent.createChooser(send, "Save the backup"));
            call.resolve();
        } catch (Exception e) {
            call.reject("could not share", e);
        }
    }

    // ---- the strips behind the clock and the gesture bar follow the app's day / dusk / night paper ----
    @PluginMethod
    public void setBars(PluginCall call) {
        final String color = call.getString("color", "#FBF4E6");
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> {
            try {
                android.view.Window w = getActivity().getWindow();
                w.getDecorView().setBackgroundColor(android.graphics.Color.parseColor(color));
                androidx.core.view.WindowInsetsControllerCompat bars = androidx.core.view.WindowCompat.getInsetsController(w, w.getDecorView());
                bars.setAppearanceLightStatusBars(!dark);
                bars.setAppearanceLightNavigationBars(!dark);
            } catch (Exception ignored) { }
        });
        call.resolve();
    }

    // ---- where a tapped notification wanted to go ----
    @PluginMethod
    public void takeRoute(PluginCall call) {
        JSObject r = new JSObject();
        r.put("route", MainActivity.takeRoute());
        call.resolve(r);
    }
}
