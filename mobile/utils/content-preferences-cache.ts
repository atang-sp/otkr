import AsyncStorage from '@react-native-async-storage/async-storage';
import type { TagPreference, UserSettings } from '@otkr/api';

export interface CachedContentPreferences {
  userId: string;
  prefs: TagPreference[];
  settings: UserSettings | null;
}

const STORAGE_KEY = 'otkr.contentPrefs.v1';
let cached: CachedContentPreferences | null = null;

export async function hydrateContentPreferencesFromStorage(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<CachedContentPreferences>;
    if (parsed && typeof parsed.userId === 'string' && Array.isArray(parsed.prefs)) {
      cached = { userId: parsed.userId, prefs: parsed.prefs, settings: parsed.settings ?? null };
    }
  } catch {
    // Corrupt or unavailable storage falls back to fetching fresh preferences.
  }
}

export function peekCachedContentPreferences(userId: string): CachedContentPreferences | null {
  return cached && cached.userId === userId ? cached : null;
}

export async function persistContentPreferences(userId: string, prefs: TagPreference[], settings: UserSettings | null) {
  cached = { userId, prefs, settings };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cached));
  } catch {
    // Persistence is a cold-start optimization; failures keep the in-memory state.
  }
}

export async function clearCachedContentPreferences() {
  cached = null;
  try {
    await AsyncStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors during sign-out/account switch.
  }
}
