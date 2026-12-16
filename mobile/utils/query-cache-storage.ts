import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import {
  collectPersistedEntries,
  hydrateQueryEntries,
  subscribeQueryCacheChanges,
  type PersistedQueryEntry,
} from './query-cache';

const STORAGE_KEY = 'otkr.queryCache.v1';
const MAX_ENTRIES = 24;
const MAX_BYTES = 600_000;
const PERSIST_DEBOUNCE_MS = 300;

let initialized = false;
let hydrated = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function selectEntries(): Record<string, PersistedQueryEntry> {
  const entries = collectPersistedEntries();
  const ordered = Object.entries(entries)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, MAX_ENTRIES);
  const selected: Record<string, PersistedQueryEntry> = {};
  let bytes = 0;
  for (const [key, entry] of ordered) {
    let serialized: string;
    try {
      serialized = JSON.stringify(entry);
    } catch {
      continue;
    }
    if (serialized.length > MAX_BYTES) continue;
    if (bytes + serialized.length > MAX_BYTES && Object.keys(selected).length > 0) continue;
    selected[key] = entry;
    bytes += serialized.length;
  }
  return selected;
}

function persistNow() {
  if (!hydrated) return;
  timer = null;
  const entries = selectEntries();
  const payload = JSON.stringify({ version: 1, entries });
  void AsyncStorage.setItem(STORAGE_KEY, payload).catch(() => {});
}

function schedulePersist() {
  if (!hydrated) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(persistNow, PERSIST_DEBOUNCE_MS);
}

/** Restore allowlisted cache entries before the app renders its first screen. */
export async function hydrateQueryCacheFromStorage(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { version?: unknown; entries?: unknown };
      if (parsed?.version === 1 && parsed.entries && typeof parsed.entries === 'object' && !Array.isArray(parsed.entries)) {
        hydrateQueryEntries(parsed.entries as Record<string, PersistedQueryEntry>);
      }
    }
  } catch {
    // Corrupt or unavailable storage must never block startup.
  } finally {
    hydrated = true;
  }
}

export function setupQueryCachePersistence() {
  if (initialized) return;
  initialized = true;
  subscribeQueryCacheChanges(schedulePersist);
  AppState.addEventListener('change', state => {
    if (state !== 'active' && timer) {
      clearTimeout(timer);
      persistNow();
    }
  });
}
