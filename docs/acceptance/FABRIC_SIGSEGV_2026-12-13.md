# Fabric cold-start SIGSEGV — root cause and fix (2026-12-13)

## Symptom

Occasional native crash on debug cold start, thread `mqt_v_js`, in Fabric commit:

```
signal 11 (SIGSEGV), code 2 (SEGV_ACCERR)
Cause: trying to execute non-executable memory.
fault addr 0x000000799eb5b650 (read)
pid: 18797, tid: 18838, name: mqt_v_js  >>> com.otkr.app.debug <<<
Process uptime: 14s
#00 pc 0000000000040650  [anon:scudo:primary]
#01 pc ... MountingCoordinator::pullTransaction(bool) const+524
#02 pc ... FabricUIManagerBinding::schedulerDidFinishTransaction
#03 pc ... Scheduler::uiManagerDidFinishTransaction
#04 pc ... UIManager::shadowTreeDidFinishTransaction
#05 pc ... ShadowTree::mount
#06 pc ... ShadowTree::tryCommit
#07 pc ... ShadowTree::commit
...
```

Tombstone source: Android dropbox `data_app_native_crash`, 2026-12-13 12:38:01, package
`com.otkr.app.debug`, reported version `v12 (0.16.9)` native shell. Full entry retained on the device;
reproduce with:

```sh
adb -s 5b997230 shell dumpsys dropbox --print > /tmp/dropbox.txt
rg -n "mqt_v_js|MountingCoordinator" /tmp/dropbox.txt
```

## Root cause

This signature is a known `react-native-screens` bug, not application code:

- Upstream race: `NativeProxy::nativeAddMutationsListener` can register the mounting override delegate
  twice on cold launch (module thread vs UI thread) without synchronisation. The registered weak
  reference can then point at freed memory, and the next `MountingCoordinator::pullTransaction` virtual
  call jumps into recycled heap → `SEGV_ACCERR` inside `[anon:scudo:primary]`.
- Fixed by software-mansion/react-native-screens#4413, first released in **4.28.0**.
- Expo SDK 57 pins `react-native-screens@~4.26.0`; the project had 4.26.2 installed, which contains the
  race.

References:

- https://github.com/software-mansion/react-native-screens/issues/4151
- https://github.com/software-mansion/react-native-screens/issues/4654
- https://github.com/software-mansion/react-native-reanimated/issues/10734

## Change in this round

- `mobile/package.json`: `react-native-screens` upgraded from `~4.26.0` (resolved 4.26.2) to `4.28.0`.
- `expo.install.exclude` lists `react-native-screens` so `expo install --check` does not try to
  downgrade it back to the SDK-pinned version. The peer range from `expo-router` is `^4.26.0`, so 4.28.0
  is accepted.
- `bun.lock` updated; `bun install --frozen-lockfile` passes.

This is a native dependency change: the JS-only debug shell on the device still runs 4.26.2 native code,
so the fix only takes effect in a rebuilt APK (EAS preview/local build). A JS reload cannot validate it.

## Reproduction attempts (before the native rebuild)

| build | cold launches | crashes |
|-------|---------------|---------|
| `com.otkr.app.debug` (JS 0.17.1, native 0.16.9 shell) | 12 | 0 |
| `com.otkr.app` (previous production release shell) | 12 | 0 |

Each iteration: `am force-stop`, `logcat -c`, launcher intent, 6 s wait, then check process liveness and
`Fatal signal|SIGSEGV|mqt_v_js|MountingCoordinator` in logcat. Upstream reported a rate around 1/60, so
24 clean launches are consistent with a rare race and do not disprove the diagnosis.

## Required follow-up

1. Build a new native APK from the 0.17.1 commit (EAS Android Preview Build, same commit as the tag).
2. Install it on the Mi MIX 2 and run at least 60 cold launches:
   `adb shell am force-stop com.otkr.app.debug; adb shell monkey -p com.otkr.app.debug -c
   android.intent.category.LAUNCHER 1` in a loop, checking the same logcat pattern.
3. If any crash remains, capture a fresh tombstone and compare `#01` against the fixed offsets before
   reopening the investigation.
