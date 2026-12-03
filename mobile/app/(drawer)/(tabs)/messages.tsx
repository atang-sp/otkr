import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity, AppState } from 'react-native';
import { useState, useCallback, useRef, useEffect } from 'react';
import { supabase } from '../../../utils/supabase';
import { Link, useFocusEffect } from 'expo-router';
import { loadConversationPage, type ConversationSummary } from '@otkr/api';

export default function MessagesScreen() {
  const { t } = useLanguage();
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const snapshot = useRef(items);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const generation = useRef(0);
  const refreshing = useRef<{ epoch: number; dirty: boolean } | null>(null);
  const reload = useRef<((epoch: number) => Promise<void>) | null>(null);
  const refresh = useCallback(async (epoch: number) => {
    if (refreshing.current?.epoch === epoch) { refreshing.current.dirty = true; return; }
    const request = { epoch, dirty: false };
    refreshing.current = request;
    setBusy(true);
    try {
      const next: ConversationSummary[] = [];
      let page;
      do {
        page = await loadConversationPage(supabase, next.at(-1));
        if (generation.current !== epoch) return;
        next.push(...page.items);
      } while (page.hasMore && next.length < snapshot.current.length);
      snapshot.current = next; setItems(next); setHasMore(page.hasMore); setError('');
    } catch { if (generation.current === epoch) setError(t('Chat.loadError')); }
    finally {
      if (refreshing.current === request) refreshing.current = null;
      if (generation.current === epoch) {
        setLoading(false); setBusy(false);
        if (request.dirty) void reload.current?.(epoch);
      }
    }
  }, [t]);
  useEffect(() => { reload.current = refresh; }, [refresh]);
  useFocusEffect(useCallback(() => {
    const epoch = ++generation.current;
    void refresh(epoch);
    const reload = () => { if (generation.current === epoch) void refresh(epoch); };
    const channel = supabase.channel('conversation-inbox')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, reload)
      .subscribe(status => { if (status === 'SUBSCRIBED') reload(); if (generation.current === epoch && ['CHANNEL_ERROR','TIMED_OUT'].includes(status)) setError(t('Chat.loadError')); });
    const listener = AppState.addEventListener('change', state => { if (state === 'active') reload(); });
    return () => { generation.current++; listener.remove(); void supabase.removeChannel(channel); };
  }, [refresh, t]));
  const loadMore = async () => {
    const epoch = generation.current;
    if (refreshing.current?.epoch === epoch || !hasMore) return;
    const request = { epoch, dirty: false };
    refreshing.current = request;
    setBusy(true);
    try {
      const page = await loadConversationPage(supabase, snapshot.current.at(-1));
      if (generation.current !== epoch) return;
      snapshot.current = [...snapshot.current, ...page.items.filter(item => !snapshot.current.some(old => old.id === item.id))];
      setItems(snapshot.current); setHasMore(page.hasMore); setError('');
    } catch { if (generation.current === epoch) setError(t('Chat.loadError')); }
    finally {
      if (refreshing.current === request) refreshing.current = null;
      if (generation.current === epoch) { setBusy(false); if (request.dirty) void refresh(epoch); }
    }
  };
  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white" /></View>;
  return <View className="flex-1 bg-background"><FlatList data={items} keyExtractor={item => item.id}
    onRefresh={() => void refresh(generation.current)} refreshing={busy}
    ListHeaderComponent={error ? <TouchableOpacity accessibilityRole="button" onPress={() => void refresh(generation.current)} className="p-4"><Text className="text-rose-400">{error} {t('Mobile.retry')}</Text></TouchableOpacity> : null}
    ListFooterComponent={hasMore ? <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void loadMore()} className="p-4"><Text className="text-rose-400">{t('Chat.loadOlder')}</Text></TouchableOpacity> : null}
    ListEmptyComponent={<Text className="text-muted-foreground text-center p-8">{t('Chat.noMessagesYet')}</Text>}
    renderItem={({ item }) => <Link href={'/messages/'+item.id} asChild><TouchableOpacity className="flex-row items-center p-4 border-b border-border">
      {item.avatar_url ? <Image source={{ uri: item.avatar_url }} className="w-12 h-12 rounded-full mr-3" /> : <View className="w-12 h-12 rounded-full mr-3 bg-zinc-800 border border-zinc-700 items-center justify-center"><Text className="text-white font-bold">{item.username.charAt(0).toUpperCase()}</Text></View>}
      <View className="flex-1"><Text className="text-foreground font-bold">{item.username}</Text><Text className="text-muted-foreground" numberOfLines={1}>{item.last_message_content}</Text></View>
      {item.unread_count > 0 && <Text accessibilityLabel={t('Chat.unreadCount', { count: item.unread_count })} className="text-white bg-rose-500 rounded-full px-2 py-1">{item.unread_count}</Text>}
    </TouchableOpacity></Link>} /></View>;
}
