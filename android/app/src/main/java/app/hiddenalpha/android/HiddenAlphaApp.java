package app.hiddenalpha.android;

import android.app.Application;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.util.Log;

import androidx.browser.customtabs.CustomTabsClient;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;

/** Remembers why the app crashed, so the next start can explain it instead of just closing again. */
public class HiddenAlphaApp extends Application {
    private static final String FILE = "last-crash.txt";

    @Override
    public void onCreate() {
        super.onCreate();
        Thread.UncaughtExceptionHandler system = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            record(this, error);
            if (system != null) system.uncaughtException(thread, error);
        });
    }

    /** Stays on the phone; it only leaves when the user shares it. Holds no account data. */
    static void record(Context context, Throwable error) {
        try (FileOutputStream out = new FileOutputStream(new File(context.getFilesDir(), FILE))) {
            String browser = CustomTabsClient.getPackageName(context, null), version = "-";
            try {
                if (browser != null) { PackageInfo p = context.getPackageManager().getPackageInfo(browser, 0); version = p.versionName; }
            } catch (Exception ignored) { }
            String text = "Hidden Alpha " + context.getPackageManager().getPackageInfo(context.getPackageName(), 0).versionName
                    + "\n" + Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE
                    + "\nBrowser: " + browser + " " + version + "\n\n" + Log.getStackTraceString(error);
            out.write(text.substring(0, Math.min(text.length(), 6000)).getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }

    /** Returns the stored report once, or null. */
    static String takeReport(Context context) {
        File file = new File(context.getFilesDir(), FILE);
        if (!file.exists()) return null;
        try (java.io.FileInputStream in = new java.io.FileInputStream(file)) {
            byte[] data = new byte[(int) file.length()];
            int n = in.read(data);
            return n > 0 ? new String(data, 0, n, StandardCharsets.UTF_8) : null;
        } catch (Exception e) {
            return null;
        } finally {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        }
    }
}
