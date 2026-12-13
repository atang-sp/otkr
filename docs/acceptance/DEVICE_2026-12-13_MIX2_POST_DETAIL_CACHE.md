# Mi MIX 2 — post detail / comments query-cache acceptance (2026-12-13, v0.17.3)

Device: Xiaomi MIX 2 (`5b997230`, Android 8.0), debug package `com.otkr.app.debug`, JS from Metro.
Native shell unchanged during this batch (screens 4.28.0 from the previous soak remains installed).

## Code under test

- `mobile/app/(drawer)/post/[id]/index.tsx`
  - Post + quote reposts: `useQuery` key `post:<id>:<viewer>`; `presentPosts` still computes media,
    likes, bookmarks and the aggregated comment count.
  - Comments: `useInfiniteQuery` key `post:<id>:<viewer>:comments`, page cursor from
    `loadCommentPage(after)`.
  - Comment likes: query keyed by the loaded comment ids
    (`post:<id>:<viewer>:comment-likes:<ids>`), with per-comment local overrides for optimistic
    like/unlike and counts.
  - Add/delete comment and reply: update the cached comment pages through the new
    `useInfiniteQuery.updateAllItems` helper (also re-anchors appended pages so loaded history is not
    dropped). The post cache's `comments_count` is incremented/decremented so the header badge updates
    immediately.
  - Replies stay in local expansion state; loading them is an explicit on-demand fetch.
- `mobile/hooks/useInfiniteQuery.ts`: added `updateAllItems(updater)`; updates the first page and all
  appended pages, preserving the anchor semantics.

All `epoch` / `requestId` / `historyBusy` / `loading` / `commentsError` state was removed from the
screen; only UI-local state (draft, reply target, expanded replies, like overrides) remains.

## Device verification (post `This is a test`)

| step | result |
|------|--------|
| Open post with 1 existing comment | comment list renders `otkr-acceptance-comment`; header badge `1` |
| Post `query-cache-comment` | comment appears at the bottom; header badge changes `1` → `2` without refetch |
| Tap like on the new comment | like count `0` → `1` |
| Reply `reply-to-comment` | reply renders expanded under the parent immediately |
| Delete the reply | reply disappears; header badge stays `2` (one top-level + one reply removed) |
| Delete a top-level comment | list updates and header badge drops to `1` |
| Delete the last test comment | empty state `暂无评论。快来抢沙发吧！`; badge hidden (`0`) |
| Back to profile | card comment counter matches the remaining state |
| Re-open post within 30 s | cached empty thread renders immediately, no spinner |
| Logcat / Metro | no query-cache, navigation or update errors |

Test comments were deleted afterwards; the post is back to 0 comments.

## Commands

```
bun test packages/api tests        # 128 pass / 0 fail, 23 files
bun run typecheck                  # clean
bun run lint                       # 0 errors
cd mobile && bunx tsc --noEmit     # clean
cd mobile && bunx eslint .         # 0 errors / 7 warnings (all pre-existing)
```

## Not covered

- Comment pagination with >30 top-level comments (no fixture with that depth); the `loadMore` button
  and cursor path are unchanged from `loadCommentPage`.
- Quote-repost rendering with a non-empty list (the two available posts have none).
- Blocked-viewer comment visibility (needs a second authenticated account).
- Realtime comment inserts: this screen did not subscribe before and still does not.
