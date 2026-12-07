package com.thevfp.brackroot;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static String pendingRoute = "";

    /** The page a tapped notification asked for ("./?tab=habits&habit=3"), handed to the app one time. */
    static synchronized String takeRoute() { String r = pendingRoute; pendingRoute = ""; return r; }
    private static synchronized void keepRoute(Intent i) {
        String r = i == null ? null : i.getStringExtra("route");
        if (r != null && !r.isEmpty()) pendingRoute = r;
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(HabitWidgetPlugin.class);
        keepRoute(getIntent());
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        keepRoute(intent);
    }

    @Override
    public void onResume() {
        super.onResume();
        // the day may have turned while the app was away
        HabitWidget.refreshAll(this);
    }
}
