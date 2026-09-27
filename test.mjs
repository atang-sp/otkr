import { readFile } from 'fs/promises';
import { join } from 'path';
import { homedir } from 'os';
const ref = process.env.SUPABASE_PROJECT_REF?.trim() || (await readFile(join(process.cwd(), 'supabase/.temp/project-ref'), 'utf8')).trim();
const token = process.env.SUPABASE_ACCESS_TOKEN?.trim() || (await readFile(join(homedir(), '.supabase/access-token'), 'utf8')).trim();
const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ query: 'SELECT tablename FROM pg_tables WHERE schemaname = \'public\'' })
});
console.log(await res.json());
