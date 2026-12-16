import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, InteractionManager } from 'react-native';
import {
  collectPersistedEntries,
  hydrateQueryEntries,
  subscribeQueryCacheChanges,
  type PersistedQueryEntry,
} from './query-cache';

const STORAGE_KEY = 'otkr.queryCache.v1';
const MAX_ENTRIES = 12;
const MAX_BYTES = 300_000;
const PERSIST_DEBOUNCE_MS = 1000;

let initialized = false;
let hydrated = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let pendingTask: { cancel: () => void } | null = null;

function selectEntriesPayload(): string {
  const entries = collectPersistedEntries();
  const ordered = Object.entries(entries)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt);
  const parts: string[] = [];
  let bytes = 0;
  for (const [key, entry] of ordered) {
    if (parts.length >= MAX_ENTRIES) break;
    let serialized: string;
    try {
      serialized = JSON.stringify(entry);
    } catch {
      continue;
    }
    if (serialized.length > MAX_BYTES) continue;
    const keyJson = JSON.stringify(key);
    const addition = keyJson.length + 1 + serialized.length;
    if (bytes + addition > MAX_BYTES && parts.length > 0) continue;
    parts.push(`${keyJson}:${serialized}`);
    bytes += addition;
  }
  return `{"version":1,"entries":{${parts.join(',')}}}`;
}

function persistNow() {
  if (!hydrated) return;
  timer = null;
  const payload = selectEntriesPayload();
  void AsyncStorage.setItem(STORAGE_KEY, payload).catch(() => {});
}

function flushPersist() {
  pendingTask?.cancel();
  pendingTask = null;
  if (timer) { clearTimeout(timer); timer = null; }
  persistNow();
}

function schedulePersist() {
  if (!hydrated) return;
  if (timer) clearTimeout(timer);
  pendingTask?.cancel();
  pendingTask = InteractionManager.runAfterInteractions(() => {
    pendingTask = null;
    timer = setTimeout(persistNow, PERSIST_DEBOUNCE_MS);
  });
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
    if (state !== 'active' && (timer || pendingTask)) flushPersist();
  });
}
