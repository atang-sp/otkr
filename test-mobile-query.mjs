import { createClient } from '@supabase/supabase-js';
import { readFile } from 'fs/promises';
import { join } from 'path';

const url = 'https://tgxvpgnxfztvtyqnxjvt.supabase.co';
const key = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InRneHZwZ254Znp0dnR5cW54anZ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk5OTY0MTQsImV4cCI6MjEwNTU3MjQxNH0.bgH0Z5h8A531XixfeWY6-bX9hzUho4fJNi6aI2iNqNA';
const supabase = createClient(url, key);

async function run() {
  const { data, error } = await supabase
    .from('posts')
    .select('*, profiles(username, avatar_url)')
    .order('created_at', { ascending: false })
    .limit(20);
  console.log('Error:', error);
  console.log('Data length:', data ? data.length : 0);
  
  const { data: data2, error: error2 } = await supabase
    .from('posts')
    .select('*, profiles:author_id(username, avatar_url)')
    .order('created_at', { ascending: false })
    .limit(20);
  console.log('Error2:', error2);
  console.log('Data2 length:', data2 ? data2.length : 0);
}
run();
