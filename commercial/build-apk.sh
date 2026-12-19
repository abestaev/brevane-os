#!/usr/bin/env bash
# Usage: EXPO_PUBLIC_API_URL=https://xxx.vercel.app ./build-apk.sh
set -euo pipefail
cd "$(dirname "$0")"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
echo "API URL: ${EXPO_PUBLIC_API_URL:-<default in src/config.ts>}"
[ -d android ] || CI=1 npx expo prebuild -p android --clean
# force a fresh JS bundle so the new EXPO_PUBLIC_API_URL is inlined
rm -rf android/app/build/generated/assets android/app/build/generated/res/react "${TMPDIR:-/tmp}"/metro-cache
cd android
./gradlew assembleRelease --max-workers=3 \
  -PreactNativeArchitectures=arm64-v8a \
  -Pandroid.enableMinifyInReleaseBuilds=false \
  -Porg.gradle.jvmargs="-Xmx2g -XX:MaxMetaspaceSize=512m"
cd ..
cp android/app/build/outputs/apk/release/app-release.apk brevane-devis.apk
ls -lh brevane-devis.apk
