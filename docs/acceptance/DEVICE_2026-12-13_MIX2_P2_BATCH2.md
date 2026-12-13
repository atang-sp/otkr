# Mi MIX 2 — P2 batch 2 + Fabric native soak (2026-12-13, v0.17.2)

Device: Xiaomi MIX 2 (`5b997230`, Android 8.0, crDroid 12.14), unlocked by the user for this run.
Debug package: `com.otkr.app.debug`. The new debug APK was built locally from the generated
`mobile/android` project after upgrading `react-native-screens` to 4.28.0, then installed with
`adb install -r` (data/login preserved). The production package `com.otkr.app` was not touched.

## Code under test

Second query-cache batch (7 screens):

- `mobile/app/(drawer)/messages/[id].tsx` — conversation cache keyed by conversation + viewer;
  newest-page/catch-up fetcher, realtime inserts merge into the cached thread, older pages append via
  `loadMessagePage(before)`, read receipts stay best-effort.
- `mobile/app/(drawer)/asks/inbox.tsx` — one query per tab (`asks:<viewer>:<tab>`); block/reject/
  restore/retract invalidate the prefix and refresh the active tab.
- `mobile/app/(drawer)/profile/[username]/followers.tsx` and `following.tsx` — `useInfiniteQuery`
  page anchors replace manual request ids/cursor refs.
- `mobile/app/(drawer)/settings/blocks.tsx` — `blocks:<viewer>`; unblock updates the cached list
  optimistically, then invalidates.
- `mobile/app/(drawer)/settings/muted-tags.tsx` — `muted-tags:<viewer>` returns tags + settings;
  mutations refresh the cache and the shared content preferences.
- `mobile/app/(drawer)/settings/invites.tsx` — `invites:<viewer>` returns codes + inviter; generate
  invalidates and refreshes.

All manual `requestId` / `generation` / `epoch` / `loading` / `refreshing` state in these files was
removed. `messages/[id]` deliberately keeps the whole loaded thread in one cache entry instead of
page-anchored appends, because a realtime insert would otherwise drop already-loaded older history.

## Device verification

| item | result |
|------|--------|
| Cold start after reinstall | feed loads, login/avatar preserved |
| Start chat from discover card `发私信` | `messages/[id]` opens with participant title |
| Send `hello-query-cache` | message renders immediately |
| Back to `私信` | conversation list shows the message (send invalidated the prefix) |
| Re-open conversation | cached thread renders with no spinner |
| `提问箱` tabs | pending shows empty box copy; answered/rejected/sent load `这里暂时空空如也。` |
| `profile/.../followers` | `还没有粉丝。` |
| `profile/.../following` | `还没有关注任何人。` |
| `settings/blocks` | `你尚未拉黑任何用户。` |
| `settings/muted-tags` | switch + hide/blur radios + add row render |
| `settings/invites` | limit/rule copy, inviter `@agent_smoke_test`, existing code list |
| Console / logcat | no query-cache or navigation errors on these screens |

## Fabric SIGSEGV soak (native 4.28.0)

60 cold launches with the rebuilt debug APK (Metro running, `adb reverse` set):

```sh
for i in $(seq 1 60); do
  adb -s 5b997230 shell am force-stop com.otkr.app.debug
  adb -s 5b997230 logcat -c
  adb -s 5b997230 shell monkey -p com.otkr.app.debug \
    -c android.intent.category.LAUNCHER 1
  sleep 5
  adb -s 5b997230 shell pidof com.otkr.app.debug
  adb -s 5b997230 logcat -d | grep -E "Fatal signal|SIGSEGV|mqt_v_js|MountingCoordinator"
done
```

Result: **60/60 launches stayed alive, 0 crash signatures**. The same loop on the old native shell
(4.26.2) was clean in 12/12 runs, which does not contradict the upstream ~1/60 rate. The rebuilt
Debug APK contains `lib/arm64-v8a/librnscreens.so` from 4.28.0, so this soak exercises the fixed
native code. Production release builds should still be soaked once after install.

## Commands

```
bun test packages/api tests        # 128 pass / 0 fail, 23 files
bun run typecheck                  # clean
bun run lint                       # 0 errors
cd mobile && bunx tsc --noEmit     # clean
cd mobile && bunx eslint .         # 0 errors / 10 warnings (all pre-existing)
```

## Not covered

- `post/[id]` comment thread still uses its existing manual epoch/cursor state; it needs a separate
  pass because comment likes and replies are updated per-row.
- P4: migration applied and RPC branch verified after this batch; see `COMMENT_COUNTS_RPC_2026-12-13.md`.
- Production `com.otkr.app` was not reinstalled during this acceptance; only the debug package and
  native debug build were used.
