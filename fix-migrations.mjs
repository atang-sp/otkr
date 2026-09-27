import { readFile } from 'fs/promises';
import { join } from 'path';
import { homedir } from 'os';
const ref = process.env.SUPABASE_PROJECT_REF?.trim() || (await readFile(join(process.cwd(), 'supabase/.temp/project-ref'), 'utf8')).trim();
const token = process.env.SUPABASE_ACCESS_TOKEN?.trim() || (await readFile(join(homedir(), '.supabase/access-token'), 'utf8')).trim();
const endpoint = `https://api.supabase.com/v1/projects/${ref}/database/query`;

async function query(sql) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(JSON.stringify(payload));
  return payload;
}

const fileContent = await readFile(join(process.cwd(), 'supabase/migrations/20260927000002_add_kink_bottles.sql'), 'utf8');

const sql = `
INSERT INTO supabase_migrations.schema_migrations(version, name, statements)
VALUES ('20260927000002', 'add_kink_bottles', ARRAY[$db$${fileContent}$db$]::text[])
ON CONFLICT (version) DO NOTHING;
`;
await query(sql);
console.log("Migration inserted.");
