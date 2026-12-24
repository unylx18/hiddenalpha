package app.hiddenalpha.android;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsCallback;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * The whole app: plays the opening film (assets/splash.html, same film as the web), then opens
 * https://www.hiddenalpha.app full screen. Links into the app skip the film.
 */
public class SplashActivity extends LauncherActivity {
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable open = this::openApp;
    private WebView film;
    private boolean opened;

    /** Called from super.onCreate(). False means: we call launchTwa() ourselves after the film. */
    @Override
    protected boolean shouldLaunchImmediately() {
        return false;
    }

    @Override
    protected void onCreate(@Nullable Bundle state) {
        super.onCreate(state);
        if (isFinishing()) return; // already running, or restarting in its own task
        String report = HiddenAlphaApp.takeReport(this);
        if (report != null) { explainCrash(report); return; }
        begin();
    }

    private void begin() {
        boolean motionOff = Settings.Global.getFloat(getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
        if (getIntent().getData() != null || motionOff) openApp(); else playFilm();
    }

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    private void playFilm() {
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

    private void openApp() {
        if (opened || isFinishing()) return;
        opened = true;
        handler.removeCallbacks(open);
        try {
            launchTwa();
        } catch (RuntimeException e) {
            HiddenAlphaApp.record(this, e);
            openInBrowser();
        }
    }

    private void openInBrowser() {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.hiddenalpha.app/radar")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } catch (ActivityNotFoundException ignored) { }
        finish();
    }

    /**
     * The library's default callback (QualityEnforcer) kills the app on purpose when the browser reports
     * a failed site verification, a 404 or no connection. Members should see the page or the browser's own
     * error screen instead, so the request is only logged and answered with "not handled".
     */
    @Override
    protected CustomTabsCallback getCustomTabsCallback() {
        return new CustomTabsCallback() {
            @Nullable
            @Override
            public Bundle extraCallbackWithResult(@NonNull String name, @Nullable Bundle args) {
                Log.w("hiddenalpha", "browser: " + name + " " + (args == null ? "" : args.getString("crash_reason")));
                return Bundle.EMPTY;
            }
        };
    }

    private void explainCrash(String report) {
        new AlertDialog.Builder(this, android.R.style.Theme_Material_Dialog_Alert)
                .setTitle("Hidden Alpha tadi tertutup sendiri")
                .setMessage("Kirim laporannya ke support supaya bisa diperbaiki. Isinya hanya tipe HP, versi Android dan pesan error.")
                .setPositiveButton("Kirim laporan", (d, w) -> {
                    startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, report), "Kirim laporan"));
                    finish();
                })
                .setNeutralButton("Buka di browser", (d, w) -> openInBrowser())
                .setNegativeButton("Coba lagi", (d, w) -> begin())
                .setCancelable(false)
                .show();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        if (film != null) film.destroy();
        super.onDestroy();
    }
}
