# Closed-test release checklist

## Confirmed production dependencies

- Vercel project `otkr` is owned by the team linked in `.vercel/project.json`. The original CI token was rejected as invalid. A project scoped replacement could read the project but failed in `vercel pull`; the team scoped token added on 2026-09-24 passed account, team, and project checks and `vercel pull`. The local Vercel CLI login is a session token and is not suitable for CI.
- The 2026-09-24 CI run confirmed both Supabase variables are present but all five `R2_*` variables are missing from Vercel Production. The deploy workflow correctly stops at its configuration check; image upload remains unverified until those variables and the upload flow are checked.
- Supabase Auth has email confirmation enabled, `site_url=https://otkr.vercel.app`, and redirect allow-list `https://otkr.vercel.app/**,http://localhost:3000/**`. The reset link points to `/auth/callback?next=/reset-password`; the callback exchanges the code for a session. Keep email links, not numeric email codes. Resend SMTP is configured as `smtp.resend.com:465` with sender `team@atang.cc.cd` and an email limit of 25 per hour. A real reset email, password update, and subsequent login succeeded on 2026-09-24. Signup confirmation delivery still needs a real mailbox check.

## External setup

1. For future rotation, create a CI token in [Vercel account tokens](https://vercel.com/account/tokens), scoped to the **whole team** that owns `otkr`, not to the `otkr` project alone. Replace the repository's [Actions secret `VERCEL_TOKEN`](https://github.com/atang-sp/otkr/settings/secrets/actions). Do not use the local CLI session token. Once a release succeeds, revoke the previous project scoped token.
2. In the Vercel project's Settings → Environment Variables, set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `R2_PUBLIC_URL` for **Production**. The public URL must be an HTTPS base URL for the bucket. Scope the R2 token to that bucket with Object Read & Write permission. Redeploy after updating runtime variables. The release job uploads a temporary WebP, reads it from the public URL, then deletes it before building.
3. Resend domain `atang.cc.cd` is verified and its Supabase integration is active. Keep email confirmation enabled, leave email links intact, and keep credentials out of the repository and chat. Confirm a new invited mailbox receives its signup email and the link returns to the site.
4. A real mailbox received the reset email, followed the link, updated the password, and signed in successfully on 2026-09-24. Keep this check in future release verification; never disclose the password or reset link.

## Release evidence

- Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run db:status`.
- GitHub Actions must show both **Quality checks** and **Deploy production** succeeding for a `master` push or manual workflow dispatch. The deployment job verifies Vercel metadata `githubCommitSha` matches the workflow commit and `otkr.vercel.app` points to that deployment.
- Check anonymous redirects for `/`, `/post/<id>`, `/profile/<username>`, and `/upload`; `/login`, `/register`, and `/forgot-password` should remain reachable.
- Use two disposable invited accounts to verify login/logout, profile edit, post upload, comment, like count, follow/unfollow, and invite consumption. Remove test users and content afterward. Verify R2 object URLs return image content and that cleanup removes them.

Do not invite external testers until SMTP, R2, the CI production deploy, and one real email recovery test all pass.
