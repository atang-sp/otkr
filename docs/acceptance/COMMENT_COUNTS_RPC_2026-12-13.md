# Comment-count RPC verification (blocked on production access)

Status: **applied and RPC branch verified against production on 2026-12-13.** The token was stored in
the GNOME keyring (Supabase CLI entry) on the development machine; the user approved applying the
migration. Remote history is now 59/59 with 0 pending. The client fallback remains in place.

## Artifacts

- Migration: `supabase/migrations/20261204000001_post_comment_counts.sql`
- Client path: `packages/api/presentation.ts` → `loadCommentCounts`
  - Calls `client.rpc('post_comment_counts', { p_post_ids: ids })`.
  - On any RPC error or missing function, falls back to selecting `comments.post_id` rows and counting
    client-side. The fallback keeps RLS semantics because both paths use the caller's client.

## Preconditions

- `SUPABASE_ACCESS_TOKEN` with permission to apply migrations to the project referenced by
  `EXPO_PUBLIC_SUPABASE_URL`.
- Network access to the Supabase management API.

## Apply

```sh
cd /home/atang/workspace/otkr
bun run db:status   # confirm 20261204000001_post_comment_counts.sql is pending
bun run db:apply    # apply pending migrations
bun run db:status   # confirm no pending migration
```

Sanity check in the SQL editor:

```sql
select proname, prosecdef
from pg_proc
where proname = 'post_comment_counts';
-- expect one row, prosecdef = false (SECURITY INVOKER)
```

## Prove the client hits the RPC (dev builds only)

Add this temporary log at the top of the RPC branch in `packages/api/presentation.ts`:

```ts
const aggregated = await client.rpc('post_comment_counts', { p_post_ids: ids });
if (typeof __DEV__ !== 'undefined' && __DEV__) {
  console.log('[comment-counts]', aggregated.error ? 'fallback' : `rpc(${aggregated.data?.length ?? 0})`);
}
if (!aggregated.error && aggregated.data) return { data: aggregated.data, error: null };
```

1. Start Metro (`cd mobile && bunx expo start --port 8081`).
2. Cold-open the app, visit the feed, a tag page, and a post detail so `presentPosts` runs.
3. In the Metro log, expect `[comment-counts] rpc(<n>)` for each batch. `fallback` means the function is
   still missing or the call failed.
4. Remove the log, run `bun test packages/api tests`, and re-run `bun run typecheck`.

## Cross-check the numbers

Pick one post and compare the client counter with what the viewer can actually see:

1. In the app, open the post detail and count the visible comment rows (and the comment counter on the
   post card).
2. In the SQL editor, compare with the raw row count:

```sql
select count(*) from public.comments where post_id = '<post-id>';
```

3. Repeat with a viewer who has blocked an author (or is blocked by them). The RPC is
   `SECURITY INVOKER`, so the counter must match the number of rows that viewer can list in the thread,
   not the service-role count.
4. Repeat with a post that has zero comments; the counter must render nothing (the UI hides `0`) but
   `comments_count` in the payload must be `0`.

Record the post id, viewer, expected count, and observed count in a new acceptance file when the
migration is applied.

## Applied result

```
$ bun run db:apply
Remote: 58 recorded; local: 59; pending: 1
  20261204000001_post_comment_counts.sql sha256:3ad14787847e
Applied 20261204000001_post_comment_counts.sql
Migration history verified

$ bun run db:status
Remote: 59 recorded; local: 59; pending: 0
```

RPC hit proof: a temporary `console.log('[comment-counts]', ...)` was added to `loadCommentCounts`,
the debug app was cold-started against Metro, and opening `主页` produced:

```
I ReactNativeJS: '[comment-counts]', 'rpc(2)'
```

The log was removed again (no code diff). `rpc(2)` means the batch returned aggregate rows for the two
posts on that page, i.e. the RPC branch ran; the fallback was not used.

Number cross-check via the management SQL API (service role, all comments):

| post id | caption | comments (all) | top-level comments |
|---------|---------|----------------|--------------------|
| `a7cf8f6a-5e63-4b32-b758-115fc584f302` | `This is a test` | 1 | 1 |
| `833a3b52-e0c3-4ca0-95ea-bd32a52dc2e8` | `Welcome to OTKr! First c…` | 1 | 1 |

The profile UI showed a comment counter of `1` on both posts, matching the SQL rows. A previous
fallback-only run (before applying the migration) also showed `0 → 1` after adding
`otkr-acceptance-comment`, so both paths were exercised.

## Still not covered

- Blocked-viewer RLS: the counter must match only visible comments when the viewer blocked (or is
  blocked by) a commenter. That needs two authenticated viewers; the current device has one account.
  `SECURITY INVOKER` keeps the RLS semantics, but this scenario is unverified.
- Comment counts for posts with 0 comments: covered by the fallback run earlier (counter hidden, payload
  `0`), not re-checked via RPC after applying.

## Rollback

The migration only adds one function. To roll back without changing the app:

```sql
drop function if exists public.post_comment_counts(uuid[]);
```

The client automatically falls back to the row scan when the RPC errors or is missing.
