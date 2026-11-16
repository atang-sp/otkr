#!/usr/bin/env node
// Create a test account via Supabase admin API.
// Usage: SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-test-account.mjs [--username NAME] [--email EMAIL] [--password PASS]
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const url = process.env.SUPABASE_URL || 'https://tgxvpgnxfztvtyqnxjvt.supabase.co';
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!key) { console.error('Set SUPABASE_SERVICE_ROLE_KEY.'); process.exit(1); }

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const username = arg('username', 'testuser_' + randomUUID().slice(0, 6));
const email = arg('email', username + '@test.otkr.local');
const password = arg('password', 'Test' + randomUUID().slice(0, 12) + '!');

const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

// 1. Insert a synthetic invite code (created_by = NULL is allowed by the trigger)
const inviteCode = 'TEST' + randomUUID().slice(0, 8).toUpperCase();
const { error: inviteError } = await client.from('invites')
  .insert({ code: inviteCode, created_by: null });
if (inviteError) { console.error('Failed to create invite code:', inviteError.message); process.exit(1); }
console.log('Invite code created:', inviteCode);

// 2. Create user via admin API
const { data, error } = await client.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: { username, invite_code: inviteCode },
});

if (error) {
  console.error('Failed to create user:', error.message);
  // Clean up the invite code
  await client.from('invites').delete().eq('code', inviteCode);
  process.exit(1);
}

const userId = data.user.id;
console.log('\n=== Test Account Created ===');
console.log('User ID:  ', userId);
console.log('Email:    ', email);
console.log('Password: ', password);
console.log('Username: ', username);

// 3. Verify profile was created by trigger
const { data: profile, error: profileError } = await client.from('profiles')
  .select('id, username, invited_by')
  .eq('id', userId)
  .single();

if (profileError || !profile) {
  console.warn('\nWARNING: Profile was not auto-created by trigger. Creating manually...');
  const { error: insertError } = await client.from('profiles')
    .insert({ id: userId, username });
  if (insertError) console.error('Manual profile creation failed:', insertError.message);
  else console.log('Profile created manually.');
} else {
  console.log('Profile:  ', profile.username, '(auto-created by trigger)');
}

// 4. Verify invite was consumed
const { data: invite } = await client.from('invites')
  .select('code, used_by, used_at')
  .eq('code', inviteCode)
  .single();
if (invite?.used_by === userId) {
  console.log('Invite:    consumed ✓');
} else {
  console.log('Invite:    not consumed (trigger may have skipped it)');
}

console.log('\nUse these credentials to log in on the Android emulator.');
