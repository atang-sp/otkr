# Production database migrations

The production project is linked in `supabase/.temp/project-ref`. Never run `supabase db reset` against production.

## Reconstructed history, 2026-09-23

The remote database initially had no `supabase_migrations.schema_migrations` table. We compared the live schema to the repository before creating the history table. The remote inventory contained six application tables (36 columns), 14 public RLS policies, three storage object policies, seven application functions, three trigger events, 13 indexes, and a public `posts` storage bucket. All six public tables had RLS enabled. The content tables had no anonymous SELECT policy. The live `handle_new_user`, invite verification and creation, like counter, username availability, and ban functions matched the final behavior represented by the migration sequence; the live like counter used `greatest(0, ...)` as in `20260922000001`. Table constraints, grants, triggers, and storage policies were also inspected. The live `MASTER01` and `OTKR2026` rows were both unused system-issued codes; ten other codes were member-issued.

`baseline/20260923_verified_remote.sql` asserted the audited inventory and then recorded the five preexisting migration versions. These entries are a **verified final-state baseline**, not evidence that each file ran through the CLI. The script is retained for audit and must not be run again. `20260923000002_retire_public_seed_invites.sql` was then applied transactionally and recorded through `npm run db:apply`. It removed only the two unused system-issued codes. Post-check: six recorded versions, zero pending, zero public seed codes, ten member-issued codes intact.

## Every future schema change

1. Add one ordered `supabase/migrations/<14-digit UTC timestamp>_<description>.sql` file. Review its effects on data, RLS, grants, Auth triggers, and storage policies. Do not edit a recorded migration.
2. Test the migration against a disposable Supabase project or local stack when available. Record the intended verification query and reverse operation in the PR.
3. Run `npm run db:status`. It reads the remote history and prints pending filenames and hashes, with no writes. A missing history table, a remote-only version, or changed recorded SQL is an error.
4. After review, run `npm run db:apply`. It uses the Supabase Management API and applies each pending file with an advisory lock and history insert in one transaction. It never blindly replays the initial schema. `SUPABASE_PROJECT_REF` and `SUPABASE_ACCESS_TOKEN` can be set in the operator's shell; otherwise the local linked project and Supabase CLI token are used. Never commit either token.
5. Run `npm run db:status` again and run the migration's verification queries. Save the output and commit SHA with the release record. The standard Supabase CLI `migration list`/`db push` can also be used once database connectivity is available, but do not run both publishers for the same pending version.

The direct database connection from this workspace failed with `LegacyDbConnectError` during `supabase migration list --linked`, so the Management API publisher was verified on the seed-code migration. The script rejects migration files with explicit transaction control; review such a file separately.

## Recovery

For a failed migration, the transaction leaves neither schema changes nor a history row. For a successful migration that needs reversal, prepare a new forward migration with the inverse SQL, test it on a copy, then apply and verify it. Restore from a verified backup if data was deleted and an inverse migration cannot recover it. Do not remove history rows or replay the initial schema to roll back production. The retired public seed codes should remain revoked; reintroducing them requires a deliberate security review.
