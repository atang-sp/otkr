import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

const command = process.argv[2] ?? 'status';
if (!['status', 'apply'].includes(command)) {
  console.error('Usage: node scripts/db-migrate.mjs [status|apply]');
  process.exit(2);
}

const root = process.cwd();
const ref = process.env.SUPABASE_PROJECT_REF?.trim()
  || (await readFile(join(root, 'supabase/.temp/project-ref'), 'utf8')).trim();
const token = process.env.SUPABASE_ACCESS_TOKEN?.trim()
  || (await readFile(join(homedir(), '.supabase/access-token'), 'utf8')).trim();
const endpoint = `https://api.supabase.com/v1/projects/${ref}/database/query`;

async function query(sql) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new Error(`Supabase SQL request failed (${response.status}); inspect the project SQL logs for details`);
  }
  return payload;
}

function literal(value) {
  return `'${value.replaceAll("'", "''")}'`;
}

const files = (await readdir(join(root, 'supabase/migrations')))
  .filter(name => /^\d{14}_.+\.sql$/.test(name))
  .sort();
const migrations = await Promise.all(files.map(async name => ({
  name,
  version: name.slice(0, 14),
  sql: await readFile(join(root, 'supabase/migrations', name), 'utf8'),
})));
if (new Set(migrations.map(x => x.version)).size !== migrations.length) {
  throw new Error('Duplicate migration version in repository');
}

const table = await query("select to_regclass('supabase_migrations.schema_migrations') is not null as present");
if (!table[0]?.present) {
  throw new Error('Remote migration history is absent. Audit and baseline before applying anything.');
}
const rows = await query('select version, name, statements from supabase_migrations.schema_migrations order by version');
const localByVersion = new Map(migrations.map(x => [x.version, x]));
for (const row of rows) {
  const local = localByVersion.get(row.version);
  if (!local) throw new Error(`Remote migration ${row.version} is missing from this checkout`);
  if (row.statements?.length === 1 && row.statements[0] !== local.sql) {
    throw new Error(`Applied migration ${row.version} differs from the remote audit copy`);
  }
}
const applied = new Set(rows.map(x => x.version));
const pending = migrations.filter(x => !applied.has(x.version));
console.log(`Remote: ${rows.length} recorded; local: ${migrations.length}; pending: ${pending.length}`);
for (const migration of pending) {
  const digest = createHash('sha256').update(migration.sql).digest('hex').slice(0, 12);
  console.log(`  ${migration.name} sha256:${digest}`);
}

if (command === 'apply') {
  for (const migration of pending) {
    if (/\b(?:BEGIN|COMMIT|ROLLBACK)\s*;/i.test(migration.sql)) {
      throw new Error(`${migration.name} contains transaction control; review and apply manually`);
    }
    const name = migration.name.slice(15, -4);
    const sql = `BEGIN;
SELECT pg_advisory_xact_lock(hashtext('otkr_schema_migrations'));
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = ${literal(migration.version)}) THEN
    RAISE EXCEPTION 'Migration already applied';
  END IF;
END $$;
${migration.sql}
INSERT INTO supabase_migrations.schema_migrations(version, name, statements)
VALUES (${literal(migration.version)}, ${literal(name)}, ARRAY[${literal(migration.sql)}]::text[]);
COMMIT;`;
    await query(sql);
    console.log(`Applied ${migration.name}`);
  }
  const after = await query('select version from supabase_migrations.schema_migrations order by version');
  if (after.length !== migrations.length || after.some((row, index) => row.version !== migrations[index].version)) {
    throw new Error('Remote migration history differs after apply');
  }
  console.log('Migration history verified');
}
