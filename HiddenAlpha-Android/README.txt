HIDDEN ALPHA ANDROID — TEST BUILD SOURCE (NOT APK)

This is an independent native Android WebView wrapper for the existing Next.js
production deployment. It does not contain the backend, database, API secrets,
or a copy of the trading engine. Internet is required. It does not auto-execute
trades. No repository or production changes have been made.

1. Extract this ZIP and open HiddenAlpha-Android in Android Studio.
2. In gradle.properties, set hiddenAlphaUrl to your verified production HTTPS
   origin (for example, your actual Vercel domain, not localhost).
3. Use JDK 17, Gradle 8.9, Android SDK 35; install missing components in Android
   Studio SDK Manager. If no Gradle wrapper is available, configure Android
   Studio to use a locally installed Gradle 8.9 distribution.
4. Sync project, then Build > Build App Bundle(s) / APK(s) > Build APK(s), or
   run gradle assembleDebug from this directory using Gradle 8.9.
5. Output: app/build/outputs/apk/debug/app-debug.apk. Debug-signed, for personal
   testing only. Transfer to your phone and install with your permission.

Splash: supplied portrait video, re-encoded as H.264, muted, about 5 seconds;
poster fallback, 6.5-second watchdog, web loading concurrently, fade out.
The native system launch splash on Android 12+ precedes the in-app video.

Before using real trading funds, test login/auth redirects, chart rendering,
market data freshness, API errors, background/resume, and order flow in a safe
paper/test environment. External HTTPS links open in the default browser; any
OAuth flows requiring return-to-app deep links may need extra configuration.
APK build and runtime are not verified in this environment: no Android SDK,
Gradle, emulator, or confirmed production URL was available. This is a proposed
source wrapper, not a completed release or a full native rewrite.
