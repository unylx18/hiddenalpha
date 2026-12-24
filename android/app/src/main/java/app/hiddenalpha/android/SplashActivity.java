package app.hiddenalpha.android;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;
import androidx.browser.customtabs.CustomTabsClient;
import androidx.browser.customtabs.CustomTabsServiceConnection;
import androidx.browser.customtabs.CustomTabsSession;

/** Plays assets/splash.html (same film as the web splash) while the browser warms up, then opens the app. */
public class SplashActivity extends Activity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable open = this::openApp;
    private CustomTabsServiceConnection connection;
    private WebView film;
    private boolean opened;

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        // Coming back through the launcher icon while the app is still open: just resume it.
        if (!isTaskRoot() && Intent.ACTION_MAIN.equals(getIntent().getAction())) { finish(); return; }
        warmUpBrowser();
        if (Settings.Global.getFloat(getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f) { openApp(); return; }
        try {
            film = new WebView(this);
            film.setBackgroundColor(Color.rgb(3, 9, 15));
            film.getSettings().setJavaScriptEnabled(true);
            film.setWebViewClient(new WebViewClient() {
                @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) { film = null; view.destroy(); openApp(); return true; }
            });
            film.addJavascriptInterface(new Object() {
                @JavascriptInterface public void done() { handler.post(open); }
            }, "Android");
            film.setOnTouchListener((v, e) -> { openApp(); return true; });
            setContentView(film);
            film.loadUrl("file:///android_asset/splash.html");
            handler.postDelayed(open, 6500); // never trap anyone here
        } catch (RuntimeException noWebView) {
            openApp();
        }
    }

    private void warmUpBrowser() {
        String browser = CustomTabsClient.getPackageName(this, null);
        if (browser == null) return;
        connection = new CustomTabsServiceConnection() {
            @Override public void onCustomTabsServiceConnected(@NonNull ComponentName name, @NonNull CustomTabsClient client) {
                client.warmup(0);
                CustomTabsSession session = client.newSession(null);
                if (session != null) session.mayLaunchUrl(Uri.parse(getString(R.string.launch_url)), null, null);
            }
            @Override public void onServiceDisconnected(ComponentName name) { }
        };
        if (!CustomTabsClient.bindCustomTabsService(this, browser, connection)) connection = null;
    }

    private void openApp() {
        if (opened || isFinishing()) return;
        opened = true;
        handler.removeCallbacks(open);
        // NEW_TASK is required: without it LauncherActivity restarts itself and gets lost with this finishing task.
        startActivity(new Intent(this, AppActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out);
        finish();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (connection != null) unbindService(connection);
        if (film != null) film.destroy();
        super.onDestroy();
    }
}
