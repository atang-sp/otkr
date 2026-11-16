/**
 * Import user profiles from Discourse forum into otkr showcase_profiles.
 *
 * Required env vars:
 *   DISCOURSE_URL           – e.g. https://atang-sp.run.place
 *   DISCOURSE_API_KEY       – Admin-level API key
 *   DISCOURSE_API_USERNAME  – Admin username (e.g. "system" or your admin user)
 *   SUPABASE_URL            – e.g. https://xxx.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY – service_role key (NOT anon key)
 *
 * Usage:
 *   node scripts/import-discourse-profiles.mjs [--dry-run] [--inspect-fields]
 *
 * --inspect-fields  Print user_fields schema and exit (run this first to see
 *                   which custom field IDs map to role / location / kinks).
 * --dry-run         Fetch and transform but don't write to Supabase.
 */

const DISCOURSE_URL = process.env.DISCOURSE_URL?.replace(/\/+$/, '');
const API_KEY = process.env.DISCOURSE_API_KEY;
const API_USERNAME = process.env.DISCOURSE_API_USERNAME || 'system';
const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const DRY_RUN = process.argv.includes('--dry-run');
const INSPECT = process.argv.includes('--inspect-fields');

// ── Field mapping ──────────────────────────────────────────────
// Discourse custom user-field IDs vary per installation.
// Run with --inspect-fields first, then fill in the correct IDs below.
const FIELD_MAP = {
  role: Number(process.env.DISCOURSE_FIELD_ROLE || '0'),
  location: Number(process.env.DISCOURSE_FIELD_LOCATION || '0'),
  kinks: Number(process.env.DISCOURSE_FIELD_KINKS || '0'),
};

function required(name, value) {
  if (!value) { console.error(`Missing env: ${name}`); process.exit(1); }
}

required('DISCOURSE_URL', DISCOURSE_URL);
required('DISCOURSE_API_KEY', API_KEY);

async function discourse(path) {
  const url = `${DISCOURSE_URL}${path}`;
  const res = await fetch(url, {
    headers: { 'Api-Key': API_KEY, 'Api-Username': API_USERNAME, Accept: 'application/json' },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Discourse ${res.status} ${path}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

// ── Inspect mode ───────────────────────────────────────────────
if (INSPECT) {
  console.log('Fetching user fields schema...\n');
  const site = await discourse('/site.json');
  const fields = site.user_fields || [];
  if (!fields.length) {
    console.log('No custom user fields found.');
  } else {
    console.log('Custom user fields:');
    for (const f of fields) {
      console.log(`  id=${f.id}  name="${f.name}"  type=${f.field_type}  description="${f.description || ''}"`);
    }
  }
  console.log('\nSet DISCOURSE_FIELD_ROLE / DISCOURSE_FIELD_LOCATION / DISCOURSE_FIELD_KINKS');
  console.log('to the matching field IDs, then re-run without --inspect-fields.');
  process.exit(0);
}

required('SUPABASE_URL', SUPABASE_URL);
required('SUPABASE_SERVICE_ROLE_KEY', SERVICE_KEY);

// ── Supabase REST helpers ──────────────────────────────────────
async function supabaseRest(method, table, body, query = '') {
  const url = `${SUPABASE_URL}/rest/v1/${table}${query}`;
  const headers = {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    'Content-Type': 'application/json',
    Prefer: method === 'POST' ? 'resolution=merge-duplicates,return=representation' : 'return=representation',
  };
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Supabase ${res.status} ${method} ${table}: ${text.slice(0, 300)}`);
  }
  return res.json();
}

// ── Fetch all active users ─────────────────────────────────────
async function fetchAllUsers() {
  const users = [];
  let page = 1;
  while (true) {
    console.log(`Fetching admin user list page ${page}...`);
    const batch = await discourse(`/admin/users/list/active.json?page=${page}&order=created&asc=true`);
    if (!batch.length) break;
    users.push(...batch);
    page++;
    await new Promise(r => setTimeout(r, 300));
  }
  return users;
}

// ── Fetch full profile (includes bio & user_fields) ────────────
async function fetchProfile(username) {
  const data = await discourse(`/u/${encodeURIComponent(username)}.json`);
  return data.user;
}

// ── Transform ──────────────────────────────────────────────────
function avatarUrl(template, size = 240) {
  if (!template) return null;
  if (template.startsWith('http')) return template.replace('{size}', String(size));
  return `${DISCOURSE_URL}${template.replace('{size}', String(size))}`;
}

function extractField(userFields, fieldId) {
  if (!fieldId || !userFields) return null;
  return userFields[String(fieldId)] || null;
}

function parseKinks(raw) {
  if (!raw) return [];
  if (typeof raw === 'string') {
    return raw.split(/[,，;；\n]+/).map(s => s.trim()).filter(Boolean);
  }
  if (Array.isArray(raw)) return raw;
  return [];
}

function transform(user) {
  const fields = user.user_fields || {};
  const roleRaw = extractField(fields, FIELD_MAP.role);
  const locationRaw = extractField(fields, FIELD_MAP.location);
  const kinksRaw = extractField(fields, FIELD_MAP.kinks);

  return {
    source: 'discourse',
    source_user_id: String(user.id),
    source_username: user.username,
    username: user.username,
    avatar_url: avatarUrl(user.avatar_template),
    bio: user.bio_raw || user.bio_excerpt || null,
    role: roleRaw || null,
    kinks: parseKinks(kinksRaw),
    location_region: locationRaw || null,
    latitude: null,
    longitude: null,
  };
}

// ── Main ───────────────────────────────────────────────────────
const adminList = await fetchAllUsers();
console.log(`Found ${adminList.length} users in admin list.`);

const profiles = [];
for (const u of adminList) {
  if (u.admin || u.username === 'system' || u.username === 'discobot') continue;
  try {
    const full = await fetchProfile(u.username);
    profiles.push(transform(full));
    await new Promise(r => setTimeout(r, 200));
  } catch (err) {
    console.warn(`  ⚠ skipped ${u.username}: ${err.message}`);
  }
}

console.log(`\nTransformed ${profiles.length} profiles.`);
if (DRY_RUN) {
  console.log('\n[DRY RUN] Sample output:');
  console.log(JSON.stringify(profiles.slice(0, 3), null, 2));
  process.exit(0);
}

// Upsert in batches of 50
const BATCH = 50;
let upserted = 0;
for (let i = 0; i < profiles.length; i += BATCH) {
  const batch = profiles.slice(i, i + BATCH);
  await supabaseRest('POST', 'showcase_profiles', batch, '?on_conflict=source,source_user_id');
  upserted += batch.length;
  console.log(`  upserted ${upserted} / ${profiles.length}`);
}

console.log(`\nDone. ${upserted} showcase profiles imported.`);
