# Mi MIX 2 — v0.17.3 production APK cold-start soak (2026-12-14)

Device: Xiaomi MIX 2 (`5b997230`, Android 8.0, crDroid 12.14). The user explicitly approved replacing
the logged-in `com.otkr.app` (v0.16.8, `@atang`) for this soak. The APK has the same signing certificate
as the installed package, so `adb install -r` kept app data and the session.

## APK under test

| item | value |
|------|-------|
| GitHub run | `49122797573` (`EAS Production Release Build`, commit `a86e5e5`) |
| artifact | `android-release-apk` → `OTKr-0.17.3.apk` |
| EAS build | `b2179de9-24fe-4e14-8288-670374644d9b`, appVersion `0.17.3`, build `54` |
| source commit | `a86e5e59e177075de18279c09ddb4cc60bc9065b` (= `v0.17.3`) |
| sha256 | `57d50a320e353291b63acc2ddeb4b1e3db62a331383a40a3d9d5f4d353842af1` |

The release workflow exports the matching **preview profile** APK for the source commit next to the
production AAB (see `.github/workflows/expo-release.yml`). It is a release/R8 build of the same commit,
so it exercises the release runtime and native `react-native-screens` 4.28.0 code. The production AAB
itself is the store artifact.

Signature comparison (both `Signer #1 certificate SHA-256`):

```
installed com.otkr.app (v0.16.8): 9b38ee31e30b93bb1effe35e279dba64d0c39eac9fe0457ba0dbfc995c0b5e24
downloaded OTKr-0.17.3.apk:      9b38ee31e30b93bb1effe35e279dba64d0c39eac9fe0457ba0dbfc995c0b5e24
```

Install:

```sh
adb -s 5b997230 install -r /tmp/opencode/v0173/OTKr-0.17.3.apk
# Success
adb -s 5b997230 shell dumpsys package com.otkr.app | grep -E "versionName|versionCode"
# versionCode=54 versionName=0.17.3
```

Login preserved: the first launch after install rendered the feed with the `A` avatar and tags
(`#spanking`, `#otk`, `#firstpost`); no login screen.

## Cold-start soak

60 iterations of the loop from `FABRIC_SIGSEGV_2026-12-13.md`: force-stop, clear logcat, launcher
intent, 6 s wait, then process liveness and a crash-signature check
(`Fatal signal|SIGSEGV|mqt_v_js|MountingCoordinator`).

```sh
for i in $(seq 1 60); do
  adb -s 5b997230 shell am force-stop com.otkr.app
  adb -s 5b997230 logcat -c
  adb -s 5b997230 shell monkey -p com.otkr.app -c android.intent.category.LAUNCHER 1
  sleep 6
  adb -s 5b997230 shell pidof com.otkr.app
  adb -s 5b997230 logcat -d | grep -E "Fatal signal|SIGSEGV|mqt_v_js|MountingCoordinator"
done
```

Result: **60/60 launches stayed alive, 0 crash signatures** (`/tmp/opencode/soak-prod-v0173.log`,
every line ends in `ok`). After the loop, the app was still logged in and rendered the feed.

Dropbox check after the soak: the `data_app_native_crash` entries contain WeChat / Google services and
the old `com.otkr.app.debug` tombstone from 2026-12-13 12:38:01. No new entry names `com.otkr.app`:

```sh
adb -s 5b997230 shell dumpsys dropbox --print > /tmp/dropbox-after-soak.txt
grep -n "data_app_native_crash" /tmp/dropbox-after-soak.txt
# 2026-12-11 21:14:34 com.tencent.mm:br
# 2026-12-13 01:04:29 com.tencent.android.qqdownloader
# 2026-12-13 12:31:32 com.google.android.googlequicksearchbox
# 2026-12-13 12:38:01 com.otkr.app.debug
# 2026-12-14 00:25:32 com.tencent.mm:br
# 2026-12-14 09:30:40 com.tencent.mm:br
```

This closes the follow-up item "soak the production release build once after install" from
`FABRIC_SIGSEGV_2026-12-13.md`.
