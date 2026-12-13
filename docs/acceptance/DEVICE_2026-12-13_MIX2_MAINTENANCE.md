# Mi MIX 2 — maintainability round acceptance (2026-12-13)

Device: Xiaomi MIX 2 (`5b997230`, Android 8.0, crDroid 12.14).
Packages under test:

- `com.otkr.app.debug` — debug APK native shell (reported `v12 (0.16.9)`), JS served by Metro from the
  0.17.1 working tree (`bunx expo start --port 8081`).
- `com.otkr.app` — previous production release shell, used only as a release-build cold-start control.
  It was never uninstalled, overwritten, or logged out.

Source state at verification: master working tree that became the `v0.17.1` release commit.

## Baseline commands (run before the changes)

```
bun test packages/api tests        # 114 pass / 0 fail, 22 files
bun run typecheck                  # clean
cd mobile && bunx tsc --noEmit     # clean
cd mobile && bunx eslint .         # 0 errors / 19 warnings
```

After the changes:

```
bun install --frozen-lockfile      # checked 1043 installs, no changes
bun test packages/api tests        # 128 pass / 0 fail, 23 files
bun run typecheck                  # clean (TypeScript 6.0.3)
bun run lint                       # 0 errors / 1 pre-existing warning
bun run build                      # Next production build succeeds
cd mobile && bunx tsc --noEmit     # clean
cd mobile && bunx eslint .         # 0 errors / 15 warnings (all pre-existing)
```

## P1 — discover split (1027 lines → 253 lines)

Result: `mobile/app/(drawer)/(tabs)/discover.tsx` is 253 lines; data/competition logic lives in
`mobile/hooks/useDiscoverFeed.ts`; the filter sheet, toolbar/chips, grid, empty state, location banner,
privacy sheet and invite sheet are standalone components under `mobile/components/discover/`.
Pagination offsets, request ids, scope key, skip/undo history and card selection were moved without
rewriting their logic.

Device flow (uiautomator dump after each step):

1. Bottom tab `发现` → screen renders toolbar with `GPS` chip (location permission already granted).
2. Card stack renders (`otkr_e2e_b_26ecb4` + back card).
3. Swipe left (`adb shell input swipe 800 1000 150 1000 350`) → next card `tester_b`,
   toolbar shows `撤销跳过`.
4. Tap `撤销跳过` → previous card restored, undo button disappears.
5. Tap current card `查看主页` → profile `@otkr_e2e_b_26ecb4` loads with tabs and follow counts.

No visual or interaction changes were made while moving the JSX.

## P2 — useQuery adoption (5 screens)

Converted to the shared query cache (keys encode viewer + filter/cursor inputs):

- `mobile/app/(drawer)/(tabs)/notifications.tsx` — `notifications:<userId>`
- `mobile/app/(drawer)/(tabs)/messages.tsx` — `conversations:<userId>`
- `mobile/components/ProfileView.tsx` — `profile:<username>:<viewer>` header + `...:<tab>:page`
- `mobile/app/(drawer)/tag/[name].tsx` — `tag:<tag>:<viewer>`
- `mobile/app/(drawer)/search.tsx` — `search:<tab>:<query>:<viewer>` plus shared `trending:tags`

All hand-written `requestId` / `generation` / `epoch` / `loading` / `refreshing` / `busy` state in these
files was deleted. Appended pages use `useInfiniteQuery` (first-page-object anchor), so a refresh drops
them automatically. Realtime events invalidate the prefix; focus revalidates only when the entry is stale.

Cache proof (temporary dev-only `console.log('[query-fetch]', key)` in `fetchQuery`, removed again):

```
LOG  [query-fetch] notifications:9b36e351-...   # first entry
# switch to 发现, return to 通知 within 30 s
# log count stayed at 1; list rendered immediately with no spinner
LOG  [query-fetch] conversations:9b36e351-...   # first entry
# switch away and back within 30 s
# log count stayed at 1
LOG  [query-fetch] profile:otkr_e2e_b_...:header
LOG  [query-fetch] profile:otkr_e2e_b_...:posts:page
# back, re-enter profile within 30 s
# both counts stayed at 1; profile rendered immediately
```

## P3 — mobile UI regression harness

- Shared harness: `tests/helpers/render-rn.js` (recordNode + functional `FlatList`/`FlashList` mocks +
  real `lucide-react-native` over mocked `react-native-svg`).
- Existing `tests/mobile-ui-regressions.test.js` now imports the shared mocks.
- New `tests/mobile-component-regressions.test.js` covers:
  - `PostItem`: `comments_count` 0 vs 1, single image vs 3-image gallery badge, caption.
  - `PostGallery`: single-image branch has no scroll view; detail multi-image uses the carousel,
    `1 / 2` counter and grid-switch label.
  - `ProfileScreen`: empty tab copy and rendered post body.
  - `DiscoverGrid`: usernames, compatibility badge, distance/region line, follow vs following label,
    showcase invite label.
  - `DiscoverCard`: profile details, compatibility copy, bio, and the four card action labels.
  - `DiscoverActiveFilters`: exactly the active chips are rendered.
  - `DiscoverFilterSheet`: all groups, applied values, switch only for radius-without-region.

Assertions use structure + copy only; no className ordering and no source-string matching.

Sabotage check: changed `(comments_count ?? 0) > 0` to `>= 0` in `PostItem`, ran
`bun test tests/mobile-component-regressions.test.js` → `PostItem hides the comment counter when
comments_count is 0` failed. Reverted and re-ran → 14 pass / 0 fail.

## Post detail and comments (device)

Opened `主页 → 测试文章` post, confirmed the comment placeholder and empty state, posted
`otkr-acceptance-comment`, saw the comment appear, returned to the profile and saw the post's comment
counter change from `0` to `1`. This exercises the current comment-count fallback path (migration not
applied; see `COMMENT_COUNTS_RPC_2026-12-13.md`).

## P4 — comment-count RPC

Blocked on `SUPABASE_ACCESS_TOKEN` (not present on this machine; no credential was requested, guessed,
or bypassed). The client still uses the documented fallback. Verification steps for the user are in
`docs/acceptance/COMMENT_COUNTS_RPC_2026-12-13.md`.

## P5 — Fabric SIGSEGV cold-start crash

Found the tombstone in Android dropbox (2026-12-13 12:38:01). Details:

```
signal 11 (SIGSEGV), code 2 (SEGV_ACCERR)
Cause: trying to execute non-executable memory.
pid: 18797, tid: 18838, name: mqt_v_js
Process uptime: 14s
#00 [anon:scudo:primary]
#01 facebook::react::MountingCoordinator::pullTransaction(bool) const+524
#02 ... FabricUIManagerBinding::schedulerDidFinishTransaction
#05 ... ShadowTree::mount
```

This matches a known `react-native-screens` race fixed in 4.28.0, not application code. See
`docs/acceptance/FABRIC_SIGSEGV_2026-12-13.md` for the full analysis and the dependency change.

Cold-start soak after the changes: 12 debug launches and 12 release-package launches, zero crashes
(`Fatal signal`/`mqt_v_js`/`MountingCoordinator` log count 0 each time). The upstream race is rare
(~1/60), so the soak does not prove the fix; the rebuilt native APK must be soaked again.

## P6 — follow-ups

- Drawer offscreen hits: with the drawer closed, uiautomator contains no drawer nodes
  (`关闭导航菜单`, `退出登录`, menu items absent); after opening and closing via the X button or by
  navigating, they disappear again. Underlying content nodes are visible while the drawer is open
  (normal). No code change made; the earlier observation is explained by dumping the tree while the
  drawer was open.
- `mobile/app/(drawer)/bottles/[id].tsx`: all `\uXXXX` escape literals replaced with the same Chinese
  text (143 escapes). Runtime-equivalent; text-based checks now work.
- TypeScript unified: root `~6.0.3` and mobile `~6.0.3` resolve to one hoisted 6.0.3; root typecheck
  passes.

## Not covered / reasons

- RPC branch not exercised: migration not deployed (no access token).
- Fabric fix not proven on-device: requires rebuilding the native debug/release APK with
  `react-native-screens` 4.28.0. The JS-only debug shell on the device still contains the 4.26.2 native
  code.
- Search pagination: search endpoints are fixed-size result lists; no infinite scroll was added.
- `messages/[id]` and the remaining `useFocusEffect` screens were intentionally left for the next
  round.
