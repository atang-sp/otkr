# Comment counts under block RLS — production cross-check (2026-12-14)

Status: **verified against production.** `post_comment_counts` is `SECURITY INVOKER`; for every
blocked state below the RPC result equalled the comment rows the viewer can select. Test data was
removed afterwards.

## Accounts and data

| role | account | notes |
|------|---------|-------|
| viewer B | `@otkr_e2e_b_26ecb4` (`b25afbd7-…`) | existing test account; credentials in `~/.config/otkr/acceptance/e2e-account-b.json` (mode 600, not in the repo) |
| commenter C | `@otkr_e2e_c_2217ec` (`e020bf86-…`) | created for this round with B's invite code and confirmed; credentials in `~/.config/otkr/acceptance/e2e-account-c.json` (mode 600, not in the repo) |
| read-only viewer | `@atang` (`9b36e351-…`) | production app v0.17.3 on the Mi MIX 2; no writes |

Test post `6341106d-ec88-4e33-83c3-ff5d28f3b78e` was authored by B with three top-level comments:
two by C (`rls-acceptance-c-1/2`) and one by B (`rls-acceptance-b`). The post and comments were
deleted at the end.

The relevant policies make both directions of a block hide the rows from the viewer:

```sql
-- public.comments SELECT and public.post_is_visible / users_can_interact
USING (public.post_is_visible(post_id) AND public.users_can_interact(author_id))
-- users_can_interact: no block row in either direction, both profiles not banned
```

## Reproduce

Credentials are read from the local files; tokens are never printed. With Bun in the repo root:

```ts
const creds = JSON.parse(await Bun.file(`/home/atang/.config/otkr/acceptance/e2e-account-b.json`).text());
const { EXPO_PUBLIC_SUPABASE_URL: url, EXPO_PUBLIC_SUPABASE_ANON_KEY: anon } =
  JSON.parse(await Bun.file('mobile/eas.json').text()).build.preview.env;
const auth = await (await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: 'POST', headers: { apikey: anon, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: creds.email, password: creds.password }),
})).json();
const h = { apikey: anon, Authorization: `Bearer ${auth.access_token}`, 'Content-Type': 'application/json' };
const rpc = await (await fetch(`${url}/rest/v1/rpc/post_comment_counts`, {
  method: 'POST', headers: h, body: JSON.stringify({ p_post_ids: [POST_ID] }),
})).json();
const visible = await (await fetch(`${url}/rest/v1/comments?post_id=eq.${POST_ID}&select=id`, { headers: h })).json();
console.log({ rpc: rpc[0]?.comment_count ?? 0, visible: visible.length });
```

Blocks are ordinary `public.blocks` inserts/deletes; both test rows were removed during cleanup.

## Results

| state | viewer | RPC `post_comment_counts` | visible `comments` rows | match |
|-------|--------|---------------------------|-------------------------|-------|
| baseline, no blocks | B | 3 | 3 | yes |
| B blocked C (viewer blocked commenter) | B | 1 | 1 (only B's own comment) | yes |
| C blocked B (viewer blocked by commenter) | B | 1 | 1 (only B's own comment) | yes |
| C blocked B (blocker's view) | C | 0 | 0 (B's post is not visible) | yes |

UI cross-check in the production app (viewer `@atang`, post `a7cf8f6a-…` "This is a test"):

1. B inserted `rls-acceptance-b-on-atang`; the app showed the comment and the header counter `1`.
2. B blocked `@atang`; after a cold start the post detail showed `暂无评论。快来抢沙发吧！` and the
   zero counter was hidden (UI hides `0`).
3. B unblocked `@atang` and deleted the comment; the post was back to its original zero comments.

This is the "viewer is blocked by commenter" direction observed through the real client RPC path,
and the API rows above cover the "viewer blocked commenter" direction exactly.

## Cleanup check

```text
posts: a7cf8f6a (This is a test), 833a3b52 (Welcome to OTKr! First community photo post)
comments a7cf8f6a: []
comments 833a3b52: [b1c39088 "测试下评论"]
blocks: []
rpc for 833a3b52: 1
```

The test post, both C comments, B's comment and both block rows are gone. Account C remains as a
confirmed test account for future two-account checks; its invite was consumed and its credentials are
only in the local credential store.

## Still not covered

- Viewers with a large comment thread (>1 page) under a block; this round used three rows on one page.
- Replies nested under a blocked author (the counter counts all rows; the UI loads replies on demand).
