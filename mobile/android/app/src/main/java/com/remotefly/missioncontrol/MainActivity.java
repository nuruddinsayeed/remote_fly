package com.remotefly.missioncontrol;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.appcompat.app.AlertDialog;
import com.getcapacitor.BridgeActivity;

/**
 * The app: a web view that shows the pages of ../frontend, the same ones as on
 * the website. What a page cannot do is in DronePlugin.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DronePlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        if (getBridge() != null && !getBridge().isMinimumWebViewInstalled()) askForNewerWebView();
    }

    /** Android's web view is an app of its own. On an old phone it may never have been updated. */
    private void askForNewerWebView() {
        new AlertDialog.Builder(this)
            .setMessage(R.string.old_web_view)
            .setPositiveButton(R.string.update, (dialog, button) -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.webview")));
                } catch (ActivityNotFoundException e) {
                    // a phone without the Play Store
                }
            })
            .show();
    }
}
