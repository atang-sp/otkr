# Comment-count RPC verification (blocked on production access)

Status: **not applied, not verified against production.** The migration exists in the repository and the
client fallback is exercised on-device. No credentials were available on the development machine and
none were fabricated.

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

## Current on-device observation

With the migration **not** applied, the fallback path produced the correct UI count after adding one
comment (`0` → `1`) and matched the single visible comment in the thread. That only proves the fallback;
it is not evidence that the RPC works in production.
