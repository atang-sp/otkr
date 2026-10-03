"use client";
import { useReaderPreferences } from '@/components/user-preferences';

export function useNsfwPreference() {
  return useReaderPreferences().settings?.show_sensitive ?? false;
}
