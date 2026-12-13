import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity, AppState } from 'react-native';
import { useCallback } from 'react';
import { supabase } from '../../../utils/supabase';
import { Link, useFocusEffect } from 'expo-router';
import { loadConversationPage, type ConversationSummary } from '@otkr/api';
import { useInfiniteQuery } from '../../../hooks/useInfiniteQuery';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { invalidateQueries } from '../../../utils/query-cache';

type ConversationCursor = { id: string; updated_at: string };

export default function MessagesScreen() {
  const { t } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const conversationsKey = userId ? `conversations:${userId}` : null;
  const feed = useInfiniteQuery<ConversationSummary, ConversationCursor>(
    conversationsKey,
    async (cursor) => {
      const page = await loadConversationPage(supabase, cursor ?? undefined);
      return {
        items: page.items,
        cursor: page.hasMore ? page.items.at(-1) ?? null : null,
        hasMore: page.hasMore,
      };
    },
    { staleTime: 30_000 },
  );
  const { refresh, revalidate, loadMore } = feed;

  useFocusEffect(useCallback(() => {
    const reload = () => {
      if (!conversationsKey) return;
      invalidateQueries(conversationsKey);
      void refresh();
    };
    const channel = supabase.channel('conversation-inbox')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, reload)
      .subscribe(status => { if (status === 'SUBSCRIBED') void revalidate(); });
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void revalidate(); });
    return () => { listener.remove(); void supabase.removeChannel(channel); };
  }, [conversationsKey, refresh, revalidate]));

  if (feed.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white" /></View>;
  const error = feed.error || feed.moreError ? t('Chat.loadError') : '';
  return <View className="flex-1 bg-background"><FlatList data={feed.items} keyExtractor={item => item.id}
    onRefresh={() => void refresh()} refreshing={feed.refreshing}
    ListHeaderComponent={error ? <TouchableOpacity accessibilityRole="button" onPress={() => void refresh()} className="p-4"><Text className="text-rose-400">{error} {t('Mobile.retry')}</Text></TouchableOpacity> : null}
    ListFooterComponent={feed.hasMore ? <TouchableOpacity accessibilityRole="button" disabled={feed.loadingMore} onPress={() => void loadMore()} className="p-4"><Text className="text-rose-400">{t('Chat.loadOlder')}</Text></TouchableOpacity> : null}
    ListEmptyComponent={<Text className="text-muted-foreground text-center p-8">{t('Chat.noMessagesYet')}</Text>}
    renderItem={({ item }) => <Link href={'/messages/'+item.id} asChild><TouchableOpacity className="flex-row items-center p-4 border-b border-border">
      {item.avatar_url ? <Image source={{ uri: item.avatar_url }} className="w-12 h-12 rounded-full mr-3" /> : <View className="w-12 h-12 rounded-full mr-3 bg-zinc-800 border border-zinc-700 items-center justify-center"><Text className="text-white font-bold">{item.username.charAt(0).toUpperCase()}</Text></View>}
      <View className="flex-1"><Text className="text-foreground font-bold">{item.username}</Text><Text className="text-muted-foreground" numberOfLines={1}>{item.last_message_content}</Text></View>
      {item.unread_count > 0 && <Text accessibilityLabel={t('Chat.unreadCount', { count: item.unread_count })} className="text-white bg-rose-500 rounded-full px-2 py-1">{item.unread_count}</Text>}
    </TouchableOpacity></Link>} /></View>;
}
