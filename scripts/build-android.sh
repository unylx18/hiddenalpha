#!/usr/bin/env bash
# Builds the unsigned release APK. Needs JDK 17+, internet access and ~3 GB of disk.
# Downloads the Android SDK and Gradle into ~/.hidden-alpha-android on first use.
set -euo pipefail
cd "$(dirname "$0")/.."
tools=${ANDROID_TOOLS_DIR:-$HOME/.hidden-alpha-android}; gradle=9.9.4
case "$(uname)" in Darwin) os=mac;; *) os=linux;; esac
export ANDROID_HOME=${ANDROID_HOME:-$tools/sdk}
export ANDROID_SDK_ROOT=$ANDROID_HOME
sdk="$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager"
mkdir -p "$tools" "$ANDROID_HOME/cmdline-tools"
if [ ! -x "$sdk" ]; then
  curl -fsSLo "$tools/cli.zip" "https://dl.google.com/android/repository/commandlinetools-$os-11076708_latest.zip"
  unzip -q "$tools/cli.zip" -d "$tools/cli" && mv "$tools/cli/cmdline-tools" "$ANDROID_HOME/cmdline-tools/latest"
fi
if [ ! -d "$tools/gradle-$gradle" ]; then
  curl -fsSLo "$tools/gradle.zip" "https://services.gradle.org/distributions/gradle-$gradle-bin.zip" && unzip -q "$tools/gradle.zip" -d "$tools"
fi
(yes || true) | "$sdk" --licenses >/dev/null
"$sdk" "platforms;android-36" "build-tools;36.0.0" >/dev/null
# Google's Maven repository sometimes refuses a request, so try a few times.
for try in 1 2 3; do
  (cd android && "$tools/gradle-$gradle/bin/gradle" --no-daemon -q :app:assembleRelease) && break
  [ "$try" = 3 ] && exit 1; sleep 20
done
"$ANDROID_HOME/build-tools/36.0.0/zipalign" -f -p 4 android/app/build/outputs/apk/release/app-release-unsigned.apk "$tools/hiddenalpha-aligned.apk"
echo "Unsigned APK: $tools/hiddenalpha-aligned.apk (sign it with apksigner, see android/README.md)"
