package app.hiddenalpha.android;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.AssetFileDescriptor;
import android.graphics.Matrix;
import android.graphics.SurfaceTexture;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;
import android.view.Surface;
import android.view.TextureView;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.LauncherActivityMetadata;
import com.google.androidbrowserhelper.trusted.WebViewFallbackActivity;

/**
 * The whole app: plays the opening film (res/raw/splash_video.mp4), then opens https://www.hiddenalpha.app
 * full screen. Links into the app skip the film. If opening through the browser ever crashed on this phone,
 * the app uses its own built-in web view from then on.
 */
public class SplashActivity extends LauncherActivity implements TextureView.SurfaceTextureListener {
    private static final String PREFS = "app", BUILT_IN = "built_in_web_view";

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable open = this::openApp;
    private TextureView view;
    private MediaPlayer player;
    private Surface surface;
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
        if (report != null) {
            prefs().edit().putBoolean(BUILT_IN, true).apply();
            explainCrash(report);
            return;
        }
        begin();
    }

    private SharedPreferences prefs() {
        return getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private void begin() {
        boolean motionOff = Settings.Global.getFloat(getContentResolver(), Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
        if (getIntent().getData() != null || motionOff) openApp(); else playFilm();
    }

    // ---- opening film ----

    @SuppressLint("ClickableViewAccessibility")
    private void playFilm() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
        view = new TextureView(this);
        view.setSurfaceTextureListener(this);
        view.setOnTouchListener((v, e) -> { openApp(); return true; }); // tap to skip
        setContentView(view);
        handler.postDelayed(open, 8000); // never trap anyone here
    }

    @Override
    public void onSurfaceTextureAvailable(@NonNull SurfaceTexture texture, int width, int height) {
        if (opened || player != null) return;
        try (AssetFileDescriptor file = getResources().openRawResourceFd(R.raw.splash_video)) {
            surface = new Surface(texture);
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build());
            player.setDataSource(file.getFileDescriptor(), file.getStartOffset(), file.getLength());
            player.setSurface(surface);
            player.setOnVideoSizeChangedListener((p, w, h) -> fill());
            player.setOnPreparedListener(p -> { fill(); if (!opened) p.start(); });
            player.setOnCompletionListener(p -> openApp());
            player.setOnErrorListener((p, what, extra) -> { openApp(); return true; });
            player.prepareAsync();
        } catch (Exception e) {
            Log.w("hiddenalpha", "film", e);
            openApp();
        }
    }

    /** Scales the film to cover the screen without distortion. */
    private void fill() {
        if (view == null || player == null) return;
        float vw = player.getVideoWidth(), vh = player.getVideoHeight(), w = view.getWidth(), h = view.getHeight();
        if (vw <= 0 || vh <= 0 || w <= 0 || h <= 0) return;
        float film = vw / vh, screen = w / h;
        Matrix m = new Matrix();
        m.setScale(film > screen ? film / screen : 1f, film > screen ? 1f : screen / film, w / 2, h / 2);
        view.setTransform(m);
    }

    @Override public void onSurfaceTextureSizeChanged(@NonNull SurfaceTexture texture, int width, int height) { fill(); }
    @Override public boolean onSurfaceTextureDestroyed(@NonNull SurfaceTexture texture) { stopFilm(); return true; }
    @Override public void onSurfaceTextureUpdated(@NonNull SurfaceTexture texture) { }

    private void stopFilm() {
        if (player != null) { player.release(); player = null; }
        if (surface != null) { surface.release(); surface = null; }
    }

    // ---- the app itself ----

    private void openApp() {
        if (opened || isFinishing()) return;
        opened = true;
        handler.removeCallbacks(open);
        if (player != null) { try { player.pause(); } catch (IllegalStateException ignored) { } } // keep the last frame while the site opens
        if (prefs().getBoolean(BUILT_IN, false)) { openBuiltIn(); return; }
        try {
            launchTwa();
        } catch (RuntimeException e) {
            HiddenAlphaApp.record(this, e);
            openBuiltIn();
        }
    }

    private void openBuiltIn() {
        try {
            startActivity(WebViewFallbackActivity.createLaunchIntent(this, getLaunchingUrl(), LauncherActivityMetadata.parse(this)));
        } catch (RuntimeException e) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://www.hiddenalpha.app/radar")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } catch (ActivityNotFoundException ignored) { }
        }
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
                .setMessage("Aplikasi sekarang memakai mode cadangan, jadi bisa langsung dipakai. Kirim laporannya ke support supaya penyebabnya bisa diperbaiki. Isinya hanya tipe HP, versi Android dan pesan error.")
                .setPositiveButton("Buka aplikasi", (d, w) -> openApp())
                .setNeutralButton("Kirim laporan", (d, w) -> {
                    startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, report), "Kirim laporan"));
                    finish();
                })
                .setCancelable(false)
                .show();
    }

    @Override
    protected void onDestroy() {
        handler.removeCallbacksAndMessages(null);
        stopFilm();
        super.onDestroy();
    }
}
