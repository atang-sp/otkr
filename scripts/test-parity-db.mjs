import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';

const name = `otkr-parity-test-${process.pid}-${Date.now()}`;
function run(args, input) {
  const result = spawnSync('docker', args, { input, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || 'Docker command failed');
  return result.stdout;
}
function sql(input) { return run(['exec', '-i', name, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '--echo-errors', '-q'], input); }
function sqlAsync(input) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['exec', '-i', name, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q']);
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.on('error', reject); child.on('close', code => code === 0 ? resolve(output) : reject(new Error(output)));
    child.stdin.end(input);
  });
}
try {
  run(['run', '-d', '--name', name, '--network', 'none', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgis/postgis:17-3.7']);
  let ready = false;
  for (let i = 0; i < 300; i++) {
    const processName = spawnSync('docker', ['exec', name, 'cat', '/proc/1/comm'], { encoding: 'utf8' }).stdout?.trim();
    if (processName === 'postgres' && spawnSync('docker', ['exec', name, 'pg_isready', '-U', 'postgres'], { stdio: 'ignore' }).status === 0) { ready = true; break; }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error('Disposable Postgres did not start');
  sql(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    -- Match Supabase projects with extensions installed outside public.
    DROP EXTENSION IF EXISTS postgis_topology;
    DROP EXTENSION IF EXISTS postgis;
    CREATE SCHEMA extensions;
    CREATE EXTENSION postgis WITH SCHEMA extensions;
    CREATE EXTENSION pg_trgm WITH SCHEMA extensions;
    CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT nullif(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS 'SELECT current_user::text';
    CREATE TABLE storage.buckets(id text PRIMARY KEY, name text, public boolean);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(), bucket_id text, name text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    GRANT SELECT,INSERT,UPDATE,DELETE ON storage.objects TO anon,authenticated;
    CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql IMMUTABLE AS 'SELECT string_to_array($1,''/'')';
    CREATE PUBLICATION supabase_realtime;
    GRANT USAGE ON SCHEMA public, auth, storage, extensions TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  `);
  const files = readdirSync('supabase/migrations').filter(file => file.endsWith('.sql')).sort();
  // Historical files predate reconstructed remote history: notification
  // triggers reference reposts, although their timestamp sorts before it.
  const notifications = files.splice(files.indexOf('20260926101619_add_notifications.sql'), 1)[0];
  files.splice(files.indexOf('20260926174500_add_reposts_feature.sql') + 1, 0, notifications);
  for (const file of files) {
    if (file === '20261003000001_parity_operations.sql') sql(readFileSync('tests/parity-legacy-fixture.sql','utf8'));
    if (file === '20261115000014_discovery_location_privacy.sql') sql(readFileSync('tests/discovery-legacy-fixture.sql', 'utf8'));
    sql(readFileSync(`supabase/migrations/${file}`, 'utf8'));
    console.log(`migration: ${file}`);
  }
  console.log(sql(readFileSync('tests/parity-db.sql', 'utf8')));
  console.log(sql(readFileSync('tests/discovery-db.sql', 'utf8')));
  const account = "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',false);";
  for (const isolation of ['READ COMMITTED', 'REPEATABLE READ']) {
    sql(account + "SELECT replace_tag_preferences((SELECT jsonb_agg(jsonb_build_object('tag','concurrent_'||n,'action','mute')) FROM generate_series(1,399) n));");
    // Hold the shared account row while the second session starts. Exactly one
    // insertion may use the last slot; overflow/stale snapshots must be rejected.
    const first = sqlAsync(account + `BEGIN ISOLATION LEVEL ${isolation}; SELECT 1 FROM user_settings WHERE user_id=auth.uid() FOR UPDATE; SELECT pg_sleep(1); INSERT INTO user_tag_prefs(user_id,tag,action) VALUES(auth.uid(),'concurrent_first','mute'); COMMIT;`);
    const second = sqlAsync(account + `BEGIN ISOLATION LEVEL ${isolation}; SELECT pg_sleep(0.15); DO $$ BEGIN BEGIN INSERT INTO user_tag_prefs(user_id,tag,action) VALUES(auth.uid(),'concurrent_second','mute'); EXCEPTION WHEN invalid_parameter_value OR serialization_failure THEN NULL; END; END $$; COMMIT;`);
    await Promise.all([first, second]);
    console.log(sql(account + "SELECT assert_true((SELECT count(*)=400 FROM user_tag_prefs),'concurrent clients cannot exceed 400 preferences');"));
    console.log(`PASS: concurrent incremental preference writes share the final slot (${isolation})`);
  }
  console.log('PASS: disposable PostgreSQL migration and permission tests; no production connections');
} finally {
  spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
}
