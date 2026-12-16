import { useLanguage } from './Language';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Text, TouchableOpacity, View } from 'react-native';
import { contentDecision, getMutedTags, getUserSettings } from '@otkr/api';
import { supabase } from '../utils/supabase';

import { Context, empty, type State, useContentPreferences } from './ContentPreferencesContext';
import { peekCachedContentPreferences, persistContentPreferences } from '../utils/content-preferences-cache';
export { useContentPreferences };
export function ContentPreferencesProvider({ userId, children }: { userId?: string; children: ReactNode }) {
  const [state, setState] = useState<State>(empty);
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++generation.current;
    if (!userId) return false;
    const cached = peekCachedContentPreferences(userId);
    try {
      const [prefs, settings] = await Promise.all([getMutedTags(supabase, userId), getUserSettings(supabase, userId)]);
      if (request === generation.current) {
        setState({ userId, prefs, settings, loaded: true, error: null });
        void persistContentPreferences(userId, prefs, settings);
      }
      return true;
    } catch {
      if (request === generation.current) {
        setState(previous => {
          const base = previous.userId === userId
            ? previous
            : cached
              ? { userId, prefs: cached.prefs, settings: cached.settings, loaded: true, error: null }
              : { ...empty, userId };
          return { ...base, error: 'Could not load content preferences. Retry to read safely.' };
        });
      }
      return false;
    }
  }, [userId]);
  useEffect(() => {
    let active = true;
    const invalidate = () => { generation.current += 1; };
    void Promise.resolve().then(() => { if (active) return refresh(); });
    return () => { active = false; invalidate(); };
  }, [refresh]);
  useEffect(() => {
    if (!userId) return;
    const channel = supabase.channel(`native-preferences-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_settings', filter: `user_id=eq.${userId}` }, () => void refresh())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'user_tag_prefs', filter: `user_id=eq.${userId}` }, () => void refresh())
      .subscribe(status => { if (status === 'SUBSCRIBED') void refresh(); });
    const listener = AppState.addEventListener('change', status => { if (status === 'active') void refresh(); });
    return () => { listener.remove(); void supabase.removeChannel(channel); };
  }, [refresh, userId]);
  const cachedForUser = userId ? peekCachedContentPreferences(userId) : null;
  const current = !userId
    ? { ...empty, loaded: true }
    : state.userId === userId
      ? state
      : cachedForUser
        ? { userId, prefs: cachedForUser.prefs, settings: cachedForUser.settings, loaded: true, error: null }
        : empty;
  return <Context.Provider value={{ ...current, refresh }}>
    {children}
  </Context.Provider>;
}
type DecisionPost = {
  id?: string;
  edited_at?: string | null;
  tags?: string[] | null;
  is_nsfw?: boolean;
  trail_posts?: { id?: string; tags?: string[] | null; is_nsfw?: boolean }[];
};

function contentDecisionToken(post: DecisionPost, prefs: State['prefs'], showSensitive?: boolean) {
  const parts = [
    post.id ?? '',
    post.edited_at ?? '',
    showSensitive ? '1' : '0',
    prefs.map(pref => `${pref.tag}:${pref.action}`).join(','),
    post.tags?.join(',') ?? '',
    post.is_nsfw ? '1' : '0',
  ];
  for (const trail of post.trail_posts ?? []) {
    parts.push(trail.id ?? '', trail.tags?.join(',') ?? '', trail.is_nsfw ? '1' : '0');
  }
  return parts.join('|');
}

export function useContentDecision(post: DecisionPost) {
  const { prefs, settings, loaded } = useContentPreferences();
  const showSensitive = settings?.show_sensitive;
  return useMemo(() => {
    const decisions = [post, ...(post.trail_posts || [])].map(value => contentDecision(value, prefs, showSensitive));
    return {
      loaded,
      decision: decisions.includes('hide') ? 'hide' : decisions.includes('blur') ? 'blur' : 'show',
      token: contentDecisionToken(post, prefs, showSensitive),
    };
  }, [loaded, post, prefs, showSensitive]);
}
export function ContentGate({ post, children }: { post: Parameters<typeof useContentDecision>[0]; children: ReactNode }) {
  const { t } = useLanguage();
  const { loaded, decision, token } = useContentDecision(post);
  const [revealed, setRevealed] = useState<string | null>(null);
  if (!loaded) return <View className="p-6"><Text className="text-muted-foreground">{t("Loading content preferences…")}</Text></View>;
  if (decision === 'hide') return <View className="p-6"><Text className="text-muted-foreground">{t("Hidden by your content preferences.")}</Text></View>;
  if (decision === 'blur' && revealed !== token) return (
    <View className="p-4">
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => setRevealed(token)}
        className="p-6 bg-card border border-rose-500/35 rounded-2xl items-center"
      >
        <Text className="text-foreground font-semibold text-base text-center">{t("Sensitive content · Tap to reveal")}</Text>
        <View className="mt-3 px-4 py-1.5 rounded-full bg-rose-500/20 border border-rose-500/40">
          <Text className="text-rose-300 text-sm font-semibold">{t("Tap to reveal")}</Text>
        </View>
      </TouchableOpacity>
    </View>
  );
  return children;
}
