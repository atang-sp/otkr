"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { getMutedTags, getUserSettings, saveUserSettings, type UserSettings, type TagPreference } from '@otkr/api';

const Context = createContext<{ prefs: TagPreference[]; settings: UserSettings | null; loaded: boolean; update: (value: UserSettingsUpdate) => Promise<void> }>({ prefs: [], settings: null, loaded: false, update: async () => {} });
type UserSettingsUpdate = Parameters<typeof saveUserSettings>[2];
export function UserPreferencesProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("Mobile");
  const [client] = useState(() => createClient());
  const [prefs, setPrefs] = useState<TagPreference[]>([]);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [loaded, setLoaded] = useState(false);
  const generation = useRef(0);
  const identity = useRef<string | null>(null);
  const [error, setError] = useState(false);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError && authError.name !== 'AuthSessionMissingError' && authError.status !== 400 && authError.status !== 401) throw authError;
    if (request !== generation.current) return;
    if (identity.current !== (user?.id ?? null)) { setPrefs([]); setSettings(null); setLoaded(false); identity.current = user?.id ?? null; }
    if (!user) { setPrefs([]); setSettings(null); setLoaded(true); setError(false); return; }
    const data = await getMutedTags(client, user.id);
    const saved = await getUserSettings(client, user.id);
    if (request === generation.current) { setPrefs(data); setSettings(saved); setLoaded(true); setError(false); }
    } catch { if (request === generation.current) setError(true); }
  }, [client]);
  useEffect(() => {
    let active = true;
    const reload = () => { if (active) void refresh().catch(() => { /* Preserve loaded preferences on a reconnect failure. */ }); };
    reload();
    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if ((session?.user.id ?? null) !== identity.current || event === 'SIGNED_OUT') { generation.current++; identity.current = session?.user.id ?? null; setLoaded(false); setSettings(null); setPrefs([]); }
      setTimeout(reload, 0);
    });
    const channel = client.channel('reader-preferences').on('postgres_changes', { event: '*', schema: 'public', table: 'user_settings' }, reload).on('postgres_changes', { event: '*', schema: 'public', table: 'user_tag_prefs' }, reload).subscribe(status => { if (status === 'SUBSCRIBED') reload(); });
    window.addEventListener('focus', reload);
    return () => { active = false; generation.current++; listener.subscription.unsubscribe(); window.removeEventListener('focus', reload); void client.removeChannel(channel); };
  }, [client, refresh]);
  const update = async (value: UserSettingsUpdate) => {
    const { data: { user } } = await client.auth.getUser();
    if (!user) throw new Error('Please sign in again.');
    const saved = await saveUserSettings(client, user.id, value);
    if (identity.current === user.id) { generation.current++; setSettings(saved); }
  };
  return <Context.Provider value={{ prefs, settings, loaded, update }}>{error && <button onClick={() => void refresh()} className="w-full p-3 text-red-500 bg-card">{t("p30")} {t("p29")}</button>}{children}</Context.Provider>;
}
export function useReaderPreferences() { return useContext(Context); }
