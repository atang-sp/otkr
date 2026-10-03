import { createContext, useContext } from 'react';
import type { TagPreference, UserSettings } from '@otkr/api';
export type State = { userId?: string; prefs: TagPreference[]; settings: UserSettings | null; loaded: boolean; error: string | null };
export const empty: State = { prefs: [], settings: null, loaded: false, error: null };
export const Context = createContext<State & { refresh: () => Promise<boolean> }>({ ...empty, refresh: async () => false });
export function useContentPreferences() { return useContext(Context); }
