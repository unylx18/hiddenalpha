package app.hiddenalpha.android;

import android.os.Bundle;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.browser.customtabs.CustomTabsCallback;

import com.google.androidbrowserhelper.trusted.LauncherActivity;

/** Opens https://www.hiddenalpha.app full screen. All settings are in AndroidManifest.xml. */
public class AppActivity extends LauncherActivity {
    /**
     * The library's default callback (QualityEnforcer) kills the app on purpose when the browser reports
     * a failed site verification, a 404 or no connection. Members should see the page or Chrome's own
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
}
