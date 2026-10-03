import { callServer } from '@otkr/api';
import { supabase } from './supabase';

const baseUrl = process.env.EXPO_PUBLIC_API_URL || '';
export function serverOperation<T>(path: string, options: { method?: 'POST' | 'DELETE'; body?: FormData } = {}) {
  return callServer<T>(supabase, baseUrl, path, options);
}
