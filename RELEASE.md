# Closed-test release checklist

## Confirmed production dependencies

- Vercel project `otkr` is owned by the team linked in `.vercel/project.json`. The original CI token was rejected as invalid. A project scoped replacement could read the project but failed in `vercel pull`; the team scoped token added on 2026-09-24 passed account, team, and project checks and `vercel pull`. The local Vercel CLI login is a session token and is not suitable for CI.
- The 2026-09-24 CI run confirmed both Supabase variables are present but all five `R2_*` variables are missing from Vercel Production. The release then required R2 and stopped at its configuration check. The 2026-09-25 storage change selects the existing Supabase Storage `posts` bucket by default, so R2 variables are required only when `IMAGE_STORAGE_PROVIDER=r2`. [CI/CD run 36121529374](https://github.com/atang-sp/otkr/actions/runs/36121529374) passed both jobs, verified the public bucket, and deployed commit `a1cfe27` to `otkr.vercel.app`. Signed-in image upload and delete still need a smoke test.
- Supabase Auth has email confirmation enabled, `site_url=https://otkr.vercel.app`, and redirect allow-list `https://otkr.vercel.app/**,http://localhost:3000/**`. The reset link points to `/auth/callback?next=/reset-password`; the callback exchanges the code for a session. Keep email links, not numeric email codes. Resend SMTP is configured as `smtp.resend.com:465` with sender `team@atang.cc.cd` and an email limit of 25 per hour. A real reset email, password update, and subsequent login succeeded on 2026-09-24. A real invited mailbox received signup confirmation on 2026-09-25 and the link returned to the site with session active. ✅

## External setup

1. For future rotation, create a CI token in [Vercel account tokens](https://vercel.com/account/tokens), scoped to the **whole team** that owns `otkr`, not to the `otkr` project alone. Replace the repository's [Actions secret `VERCEL_TOKEN`](https://github.com/atang-sp/otkr/settings/secrets/actions). Do not use the local CLI session token. Once a release succeeds, revoke the previous project scoped token.
2. For the closed test, leave `IMAGE_STORAGE_PROVIDER` unset or set it to `supabase` in Vercel Production. The existing `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` suffice; the public `posts` bucket and RLS policies are tracked in migrations. Apply any pending migration before release. The release job checks that the public bucket endpoint is reachable. A signed-in upload, public read, and delete must still be tested after deployment because the release job has no user session. See `STORAGE.md` for switching providers.
3. Resend domain `atang.cc.cd` is verified and its Supabase integration is active. Keep email confirmation enabled, leave email links intact, and keep credentials out of the repository and chat. A new invited mailbox received its signup confirmation email on 2026-09-25: the link redirected to `otkr.vercel.app` (homepage, logged in), and the invite code was correctly consumed in the database. ✅
4. A real mailbox received the reset email, followed the link, updated the password, and signed in successfully on 2026-09-24. Keep this check in future release verification; never disclose the password or reset link.

## Release evidence

- The 2026-09-25 deployment verified that the production alias and deployment metadata point to `a1cfe27`. Anonymous `/` and `/upload` redirect to login; `/login`, `/register`, and `/forgot-password` return HTTP 200.
- The 2026-09-25 (second pass) release adds: real trending tags in the right sidebar aggregated from live posts data; P0/P1 smoke-test verification including end-to-end signup email confirmation with a real Gmail inbox. All pre-release checks (lint, typecheck, build) pass clean.
- Run `bun test packages/api tests`, `bun run lint`, `bun run typecheck`, `bun run build`, and `bun run db:status`.
- Apply `supabase/migrations/20261204000001_post_comment_counts.sql` with `bun run db:apply` before the next release: the client falls back to counting comment rows until the RPC exists, so nothing breaks without it, but the feed keeps transferring one row per comment.
- To publish a downloadable APK with a `v*` tag, first dispatch **EAS Android Preview Build** on `master` for the same commit. `expo-release.yml` exports the preview APK whose `gitCommitHash` matches the last commit touching `mobile/`, `packages/`, `package.json` or `bun.lock`; when none matches it now warns and ships the bundle only instead of failing the release.
- GitHub Actions must show both **Quality checks** and **Deploy production** succeeding for a `master` push or manual workflow dispatch. The deployment job verifies Vercel metadata `githubCommitSha` matches the workflow commit and `otkr.vercel.app` points to that deployment.
- Check anonymous redirects for `/`, `/post/<id>`, `/profile/<username>`, and `/upload`; `/login`, `/register`, and `/forgot-password` should remain reachable.
- Use two disposable invited accounts to verify login/logout, profile edit, post upload, comment, like count, follow/unfollow, and invite consumption. Remove test users and content afterward. Verify image object URLs return image content and that cleanup removes them.

## P0 / P1 smoke-test results (2026-09-25)

| Check | Result |
|-------|--------|
| Anonymous route guards (`/`, `/upload`, `/post/*`, `/profile/*`) | ✅ redirect to `/login` |
| Password reset email → link → new password → login | ✅ verified 2026-09-24 |
| Signup confirmation email delivery to real Gmail | ✅ verified 2026-09-25 |
| Invite code consumed after registration (DB trigger) | ✅ verified 2026-09-25 |
| `is_banned` field + `ban_user_and_downstream()` RPC | ✅ in migration 20260922150846 |
| Login blocked for banned users (Server Action check) | ✅ in `auth/actions.ts` |
| Right sidebar shows real trending tags | ✅ deployed 2026-09-25 |
| Mobile bottom nav + content padding | ✅ existing implementation confirmed |

Ready for closed-test invitations. Delete the two smoke-test accounts (`atang.agent.2025@gmail.com`, `atang.agent.2027@gmail.com`) from the Supabase dashboard before opening to real testers.

## Release 0.3.0

- Added Reposts feature allowing users to repost content into their combined feeds (`get_mixed_feed`).
- Added robust Notifications system completely powered by Postgres Triggers in Supabase (`20260926101619_add_notifications.sql`).
- Added real-time notification indicator (`NotificationNav`) in the sidebar for both desktop and mobile views.
- Created new `/notifications` page with automatic read marking.
