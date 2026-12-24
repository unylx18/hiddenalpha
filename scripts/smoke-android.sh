#!/usr/bin/env bash
# Installs APKs on an emulator the way a phone gets them (with an installer name, so Chrome enforces
# site verification), opens each one and saves screenshots and logs.
# Usage: smoke-android.sh <output dir> <name=apk> [<name=apk> ...]. APKs get a throwaway key, except one named "signed", which
# is installed as it is, so the real site verification is tested.
set -euo pipefail
out=$1; shift; mkdir -p "$out"
export ANDROID_AVD_HOME="$out/avd"; mkdir -p "$ANDROID_AVD_HOME"; trap 'rm -rf "$out/avd" "$out/t.jks" "$out"/*.idsig "$out"/*.apk' EXIT
sdk=$ANDROID_HOME; export ANDROID_SDK_ROOT=$sdk; adb=$sdk/platform-tools/adb; img="system-images;android-${API:-36};google_apis;x86_64"
(yes 2>/dev/null || true) | "$sdk/cmdline-tools/latest/bin/sdkmanager" emulator "$img" >/dev/null
keytool -genkeypair -keystore "$out/t.jks" -alias t -keyalg RSA -validity 9 -storepass testtest -dname CN=test 2>/dev/null
echo no | "$sdk/cmdline-tools/latest/bin/avdmanager" create avd -f -n smoke -k "$img" -d pixel_6 >/dev/null
"$sdk/emulator/emulator" -avd smoke -no-window -no-audio -no-boot-anim -gpu swiftshader_indirect -no-snapshot -memory 4096 >"$out/emulator.log" 2>&1 &
timeout 300 bash -c "until [ \"\$($adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')\" = 1 ]; do sleep 3; done"
sleep 20
a() { timeout "${T:-30}" "$adb" "$@"; }
{ a shell getprop ro.build.version.release; a shell dumpsys package com.android.chrome | grep versionName; } > "$out/device.txt" || true
# Fresh Chrome: only skip its welcome screen. Site verification stays on.
a shell "echo 'chrome --disable-fre --no-default-browser-check --no-first-run --enable-features=TrustedWebActivityQualityEnforcement,TrustedWebActivityQualityEnforcementForced' > /data/local/tmp/chrome-command-line"
# Huawei phones have no Chrome and no Google services: test like that too.
[ "${NO_CHROME:-0}" = 1 ] && for p in com.android.chrome com.google.android.gms; do a shell pm disable-user --user 0 $p || true; done
a shell settings put secure immersive_mode_confirmations confirmed || true
fail=0
for item in "$@"; do
  name=${item%%=*} apk=${item#*=}
  if [ "$name" = signed ]; then cp "$apk" "$out/$name.apk"; else "$sdk/build-tools/36.0.0/apksigner" sign --ks "$out/t.jks" --ks-pass pass:testtest --out "$out/$name.apk" "$apk"; fi
  a uninstall app.hiddenalpha.android >/dev/null 2>&1 || true
  T=90 a install -i com.android.chrome "$out/$name.apk"
  a logcat -c || true
  act=$(a shell cmd package resolve-activity --brief -c android.intent.category.LAUNCHER app.hiddenalpha.android | tail -1 | tr -d '\r' | cut -d/ -f2)
  a shell am start -n app.hiddenalpha.android/$act -a android.intent.action.MAIN -c android.intent.category.LAUNCHER
  for s in 01 02 03 04 05 06 07 08 09 10; do a exec-out screencap -p > "$out/$name-film$s.png" || true; done
  for s in 16 30; do sleep 10; a exec-out screencap -p > "$out/$name-$s.png" || true; done
  # come back through the icon while it is still open
  a shell input keyevent HOME; sleep 2; a shell am start -n app.hiddenalpha.android/$act -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -f 0x10200000; sleep 8; a exec-out screencap -p > "$out/$name-again.png" || true
  # Cold start again while recording, so the splash film itself can be checked.
  a shell am force-stop app.hiddenalpha.android; sleep 3
  a shell screenrecord --time-limit 15 --size 540x1200 /sdcard/splash.mp4 & rec=$!
  sleep 2; a shell am start -n app.hiddenalpha.android/$act -a android.intent.action.MAIN -c android.intent.category.LAUNCHER || true
  wait $rec || true; sleep 2; a pull /sdcard/splash.mp4 "$out/$name-splash.mp4" || true
  a shell dumpsys activity activities | grep -E "ResumedActivity|topResumed" > "$out/$name-activity.txt" || true
  a logcat -d > "$out/l" || true
  grep -E "AndroidRuntime|FATAL|hiddenalpha|TWALauncher|QualityEnf" "$out/l" | tail -80 > "$out/$name-log.txt" || true; rm -f "$out/l"
  grep -q "FATAL EXCEPTION" "$out/$name-log.txt" && { echo "$name CRASHED"; fail=1; } || echo "$name ok"
done
T=10 a emu kill || true
exit $fail
