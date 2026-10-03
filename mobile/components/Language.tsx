import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Text, TouchableOpacity } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isLocale, translate, translateError, type Locale } from '@otkr/i18n';
import { useContentPreferences } from './ContentPreferencesContext';
import { saveUserSettings } from '@otkr/api';
import { supabase } from '../utils/supabase';
const Context = createContext({ locale: 'zh' as Locale, t: (key: string, values?: Record<string, string | number>) => translate('zh', key, values), errorText: (error: unknown) => translateError('zh', error), setLocale: async (_locale: Locale) => {} });
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [localLocale, setLocal] = useState<Locale>('zh');
  const { settings, refresh, error } = useContentPreferences();
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem('otkr.locale').then(value => { if (active && isLocale(value)) setLocal(value); }).catch(() => { /* Account locale remains authoritative; storage may be unavailable. */ });
    return () => { active = false; };
  }, []);
  const locale = settings && isLocale(settings.locale) ? settings.locale : localLocale;
  const t = useCallback((key: string, values?: Record<string, string | number>) => translate(locale, key, values), [locale]);
  const errorText = useCallback((error: unknown) => translateError(locale, error), [locale]);
  const setLocale = async (value: Locale) => {
    await AsyncStorage.setItem('otkr.locale', value);
    setLocal(value);
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user) {
      try {
        await saveUserSettings(supabase, session.user.id, { locale: value });
        await refresh();
      } catch {
        // Fallback to local only if sync fails
      }
    }
  };
  return <Context.Provider value={{ locale, t, errorText, setLocale }}>{error && <TouchableOpacity accessibilityRole="button" onPress={() => void refresh()} className="p-3 bg-card"><Text className="text-red-400">{translate(locale, "Loading failed. Please retry.")}</Text></TouchableOpacity>}{children}</Context.Provider>;
}
export function useLanguage() { return useContext(Context); }
