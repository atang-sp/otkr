import { readFileSync } from 'node:fs';

const path = '.vercel/.env.production.local';
const contents = readFileSync(path, 'utf8');
const required = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
];
const recommended = [
  'CORS_ALLOWED_ORIGINS',
];
const configured = new Map(contents.split('\n')
  .filter(line => line && !line.startsWith('#'))
  .map(line => {
    const separator = line.indexOf('=');
    const name = line.slice(0, separator);
    const raw = line.slice(separator + 1).trim();
    return [name, raw.replace(/^"(.*)"$/, '$1')];
  }));
const provider = configured.get('IMAGE_STORAGE_PROVIDER') || 'supabase';
if (!['supabase', 'r2'].includes(provider)) {
  console.error(`Unsupported IMAGE_STORAGE_PROVIDER: ${provider}`);
  process.exit(1);
}
if (provider === 'r2') {
  required.push(
    'R2_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET_NAME',
    'R2_PUBLIC_URL',
  );
}
const missing = required.filter(name => !configured.get(name));
if (missing.length) {
  console.error(`Missing Vercel production variables: ${missing.join(', ')}`);
  process.exit(1);
}
const warned = recommended.filter(name => !configured.get(name));
if (warned.length) {
  console.warn(`WARNING: Recommended variables not set (deploy continues): ${warned.join(', ')}`);
}
console.log(`Required production variables are configured for ${provider}`);
