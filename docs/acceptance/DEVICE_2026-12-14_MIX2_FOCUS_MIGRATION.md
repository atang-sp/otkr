# Mi MIX 2 — remaining focus-fetch screens moved to query cache (2026-12-14)

Device: Xiaomi MIX 2 (`5b997230`, Android 8.0). Debug package `com.otkr.app.debug` (native
`react-native-screens` 4.28.0 from the previous soak) with JS served by Metro; logged in as `@atang`.
The production package `com.otkr.app` was left at v0.17.3 during this batch.

## Code under test

| screen | cache keys | notes |
|--------|-----------|-------|
| `mobile/app/(drawer)/my-profile.tsx` | `my-profile:<viewer>` | replaces `useFocusEffect` + generation counter; ProfileView keeps its own `profile:<username>:<viewer>:*` keys |
| `mobile/app/(drawer)/post/[id]/edit.tsx` | `post-edit:<id>` | query returns `{ post, expired }`; draft caption/tags stay local; save updates the query cache and invalidates `post:<id>` + `profile:` |
| `mobile/app/(drawer)/bottles/template/[id].tsx` | `bottle-template:<id>:<viewer>`, `bottle-template-respondents:<id>:<viewer>` | detail + viewer bottle in `useQuery`; respondents pagination in `useInfiniteQuery` with offset cursor |
| `mobile/app/(drawer)/admin/reports.tsx` | `admin-check:<viewer>`, `admin-reports:<viewer>:<status>:<target>` | admin check in `useQuery`; report queue in `useInfiniteQuery`; filters are part of the key; mutations invalidate + refresh |
| `mobile/components/PreferenceBottlesScreen.tsx` | `preference-bottles:<viewer>` | templates + saved bottles + share map + region tag in one query; pin refreshes the query |
| `mobile/app/(drawer)/reblog/[id].tsx` | — | already a redirect-only route (no `useFocusEffect`, no fetching); no change |

Supporting cache invalidations: `bottles/[id].tsx` invalidates the template/respondents/preference/profile
keys after saving a bottle; `settings/edit-profile.tsx` invalidates `my-profile:` and `profile:` after a
profile save so a username change cannot leave a stale route.

All hand-written `requestId` / `generation` / `epoch` / `loading` / `refreshing` / `cursor` state in
these screens was removed. Appended list pages are anchored to the first-page object through
`useInfiniteQuery`, so a refresh/filter change drops them.

Remaining `useFocusEffect` occurrences are not manual fetch state: `useQuery`, `useInfiniteQuery`
wrappers, `useDiscoverFeed`, realtime/foreground subscriptions in notifications/messages, and the
operation-lifecycle guard in `ProfileView`.

## Static checks

```
bun test packages/api tests          # 128 pass / 0 fail, 23 files
bun run typecheck                    # clean
bun run lint                         # 0 errors / 1 pre-existing warning
bun run build                        # Next production build succeeds
cd mobile && bunx tsc --noEmit       # clean
cd mobile && bunx eslint .           # 0 errors / 5 warnings (all pre-existing)
```

## Device verification

A temporary dev-only `console.log('[query-fetch]', key)` was added to `fetchQuery` in
`mobile/utils/query-cache.ts` (removed afterwards; no diff) to count actual requests. Each screen was
opened, left, and reopened within 30 s; uiautomator dumps confirmed content on re-entry (no white
screen).

| screen | first entry (keys fetched) | re-entry < 30 s | result |
|--------|---------------------------|-----------------|--------|
| my-profile | `my-profile:9b36…`, `profile:atang:9b36…:header`, `profile:atang:9b36…:posts:page` (20:33:11–16) | back → drawer → 主页 at 20:33:27 | none of the three keys refetched; profile rendered; only the stale feed key refreshed |
| post edit | `post-edit:a7cf8f6a…` at 20:33:53; post older than 30 min → `30 分钟编辑窗口已过期。` | reopened at 20:34:10 (17 s) | no `post-edit` refetch; expired state rendered |
| bottles/template | `bottle-template:258c049e…:<viewer>`, `bottle-template-respondents:258c049e…:<viewer>` at 20:34:55 | reopened at 20:35:11 (16 s) | neither key refetched; template + respondents copy rendered |
| admin/reports | `admin-check:<viewer>`, `admin-reports:<viewer>:pending:all` at 20:35:33–35 | filter `全部` fetched `…:all:all` once at 20:35:55; back/reopen at 20:36:12 (37 s after the pending fetch) refetched `pending:all` once (stale > 30 s), then reopen within 30 s added no fetch | filters + empty-queue copy rendered; admin check not refetched on focus |
| PreferenceBottles | `preference-bottles:<viewer>` at 20:36:40 | reopened at 20:36:56 (16 s) | no `preference-bottles` refetch; template list rendered |
| reblog | `otkr://reblog/833a3b52-…` at 20:37 | — | redirected to `发布帖子` with the source post; no fetch; unchanged redirect-only screen |

Log snippets (ReactNativeJS):

```
[query-fetch] my-profile:9b36e351-...
[query-fetch] profile:atang:9b36e351-...:header
[query-fetch] profile:atang:9b36e351-...:posts:page
[query-fetch] post-edit:a7cf8f6a-5e63-4b32-b758-115fc584f302
[query-fetch] bottle-template:258c049e-e8c9-4e5b-a0d7-05c20f598fcd:9b36e351-...
[query-fetch] bottle-template-respondents:258c049e-e8c9-4e5b-a0d7-05c20f598fcd:9b36e351-...
[query-fetch] admin-check:9b36e351-...
[query-fetch] admin-reports:9b36e351-...:pending:all
[query-fetch] admin-reports:9b36e351-...:all:all
[query-fetch] preference-bottles:9b36e351-...
```

## Not covered

- Saving the post-edit form on-device: the only owned post is older than the 30-minute edit window, so
  the screen correctly showed the expired state; the save path is unchanged and covered by the API tests.
- Saving/pinning a preference bottle on-device: the cache invalidation was added to the existing save/pin
  handlers but no production bottle was modified in this batch.
- Admin report pagination with >30 reports (the pending queue was empty; the `useInfiniteQuery` cursor is
  the same `loadReports` cursor used before).
- Bottle template respondents pagination with >20 respondents (the fixture template has none).
