#!/usr/bin/env bash
# Installs the built APK (signed with a throwaway key) on an emulator, opens it and saves screenshots.
# Usage: smoke-android.sh <unsigned.apk> <output dir>. Needs KVM and the SDK from build-android.sh.
set -euo pipefail
apk=$1 out=$2; mkdir -p "$out"
export ANDROID_AVD_HOME="$out/avd"; mkdir -p "$ANDROID_AVD_HOME"; trap 'rm -rf "$out/avd" "$out/t.jks" "$out"/*.idsig' EXIT
sdk=$ANDROID_HOME; export ANDROID_SDK_ROOT=$sdk; adb=$sdk/platform-tools/adb; img='system-images;android-34;google_apis;x86_64'
(yes 2>/dev/null || true) | "$sdk/cmdline-tools/latest/bin/sdkmanager" emulator "$img" >/dev/null
keytool -genkeypair -keystore "$out/t.jks" -alias t -keyalg RSA -validity 9 -storepass testtest -dname CN=test 2>/dev/null
"$sdk/build-tools/36.0.0/apksigner" sign --ks "$out/t.jks" --ks-pass pass:testtest --out "$out/test.apk" "$apk"
echo no | "$sdk/cmdline-tools/latest/bin/avdmanager" create avd -f -n smoke -k "$img" -d pixel_6 >/dev/null
"$sdk/emulator/emulator" -avd smoke -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -memory 4096 >"$out/emulator.log" 2>&1 &
timeout 300 bash -c "until [ \"\$($adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')\" = 1 ]; do sleep 3; done"
sleep 15; "$adb" install -r "$out/test.apk"
start() { "$adb" shell am start -W -n app.hiddenalpha.android/.SplashActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER; }
log() { timeout 30 "$adb" logcat -d > "$out/logcat-full.txt" || true; grep -E "AndroidRuntime|FATAL|hiddenalpha|TWALauncher|ActivityTaskManager" "$out/logcat-full.txt" | tail -120 > "$out/logcat.txt" || true; rm -f "$out/logcat-full.txt"; }
shot() { timeout 20 "$adb" exec-out screencap -p > "$out/$1.png" || true; }
# Fresh Chrome: skip its welcome screen, and treat the site link as verified (it is once assetlinks.json is live).
"$adb" shell am set-debug-app --persistent com.android.chrome
"$adb" shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run --disable-digital-asset-link-verification-for-url=\"https://www.hiddenalpha.app\"' > /data/local/tmp/chrome-command-line"
"$adb" logcat -c || true
start & for i in 01 02 03 04 05 06 07 08 09 10 11 12; do shot "launch-$i"; done; sleep 20; shot app
timeout 20 "$adb" shell dumpsys activity activities | grep -E "ResumedActivity|topResumed" > "$out/activity.txt" || true
log
timeout 10 "$adb" emu kill || true

if grep -q "FATAL EXCEPTION" "$out/logcat.txt"; then echo "App crashed"; cat "$out/logcat.txt"; exit 1; fi
