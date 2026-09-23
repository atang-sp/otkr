# Closed-test release checklist

## Confirmed production dependencies

- Vercel project `otkr` is owned by the team linked in `.vercel/project.json`. Production was serving commit `5f1a9ca` before this release. GitHub Actions quality checks passed, but the deploy job rejected the stored `VERCEL_TOKEN` as invalid. The local Vercel CLI login is a session token and is not suitable for CI. Vercel rejected API token creation through that session with `Cannot create tokens for this app.`
- Vercel Production currently has the two Supabase variables but lacks all five `R2_*` variables. The image upload action requires them at runtime; a post cannot be uploaded through the site until they are configured. The deploy workflow now checks that the required variables are present after `vercel pull`.
- Supabase Auth has email confirmation enabled, `site_url=https://otkr.vercel.app`, and redirect allow-list `https://otkr.vercel.app/**,http://localhost:3000/**`. The reset link points to `/auth/callback?next=/reset-password`; the callback exchanges the code for a session. Keep email links, not numeric email codes. Current SMTP host and sender are empty; the default service allows only Supabase team-member addresses and the remote limit is two auth emails per hour. This is not enough for real invitees.

## External setup

1. In [Vercel account tokens](https://vercel.com/account/tokens), create `otkr-github-actions-production`, scoped to the team that owns `otkr`, with a chosen expiry. Copy it once into the repository's [Actions secret `VERCEL_TOKEN`](https://github.com/atang-sp/otkr/settings/secrets/actions). Do not use the local CLI session token. Rerun the push workflow after updating the secret.
2. In the Vercel project's Settings → Environment Variables, set `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, and `R2_PUBLIC_URL` for **Production**. The public URL must be an HTTPS base URL for the bucket. Redeploy after updating runtime variables.
3. Choose a transactional email provider with SMTP. Resend is a simple small-test option; Postmark or another SMTP provider also works. Verify a sending domain and its SPF/DKIM records, then in Supabase Authentication → Emails → SMTP Settings set sender address/name, host, port, username, and password. Keep email confirmation enabled. For Resend, the documented SMTP host is `smtp.resend.com`, port `465`, username `resend`, and password is a provider API key. Avoid putting credentials in the repository or chat. The Supabase auth email rate limit can be adjusted after SMTP is enabled; 30 per hour is sufficient for a small invited group.
4. With a mailbox you control, request a reset at `/forgot-password`, open the link in the same browser, set a new password yourself, then sign in and confirm the old reset link no longer works. Do not disclose the password. Also register a new invited mailbox and confirm the signup email arrives and leads back to the site.

## Release evidence

- Run `npm run lint`, `npm run typecheck`, `npm run build`, and `npm run db:status`.
- GitHub Actions must show both **Quality checks** and **Deploy production** succeeding for the pushed commit. Confirm the Vercel deployment metadata `githubCommitSha` equals that commit, and `https://otkr.vercel.app` resolves to the deployment.
- Check anonymous redirects for `/`, `/post/<id>`, `/profile/<username>`, and `/upload`; `/login`, `/register`, and `/forgot-password` should remain reachable.
- Use two disposable invited accounts to verify login/logout, profile edit, post upload, comment, like count, follow/unfollow, and invite consumption. Remove test users and content afterward. Verify R2 object URLs return image content and that cleanup removes them.

Do not invite external testers until SMTP, R2, the CI production deploy, and one real email recovery test all pass.
