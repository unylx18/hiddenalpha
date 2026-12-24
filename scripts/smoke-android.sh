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
"$sdk/emulator/emulator" -avd smoke -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot >"$out/emulator.log" 2>&1 &
timeout 300 bash -c "until [ \"\$($adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')\" = 1 ]; do sleep 3; done"
sleep 15; "$adb" install -r "$out/test.apk"
"$adb" shell monkey -p app.hiddenalpha.android -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 14   # first run: warms WebView
"$adb" exec-out screencap -p > "$out/first-run.png"
"$adb" shell am force-stop app.hiddenalpha.android; "$adb" shell input keyevent HOME; sleep 2; "$adb" logcat -c
"$adb" shell screenrecord --time-limit 14 /sdcard/run.mp4 & sleep 1
"$adb" shell monkey -p app.hiddenalpha.android -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 15; wait %2 || true
"$adb" pull /sdcard/run.mp4 "$out/run.mp4" >/dev/null
"$adb" exec-out screencap -p > "$out/app.png"
"$adb" shell dumpsys activity activities | grep -E "ResumedActivity|topResumed" > "$out/activity.txt" || true
"$adb" shell dumpsys package app.hiddenalpha.android | grep -A6 "Domain verification" >> "$out/activity.txt" || true
"$adb" logcat -d | grep -E "AndroidRuntime|FATAL|hiddenalpha|TWA" | tail -60 > "$out/logcat.txt" || true
"$adb" emu kill || true

if grep -q "FATAL EXCEPTION" "$out/logcat.txt"; then echo "App crashed"; cat "$out/logcat.txt"; exit 1; fi
