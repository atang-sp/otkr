import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity } from 'react-native';
import { useCallback, useRef } from 'react';
import { supabase } from '../../../utils/supabase';
import { Link, type Href, useFocusEffect } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { markNotificationsRead, notificationTarget, notificationTextKey, loadNotificationPage, type NotificationItem } from '@otkr/api';
import { observeForeground } from '../../../utils/foreground';
import { formatRelativeTime } from '../../../utils/time';
import { useInfiniteQuery } from '../../../hooks/useInfiniteQuery';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { invalidateQueries } from '../../../utils/query-cache';

type NotificationCursor = { id: string; created_at: string };

export default function NotificationsScreen() {
  const { t, locale } = useLanguage();
  const { colorScheme } = useColorScheme();
  const { session, refreshUnread } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const foreground = useRef<ReturnType<typeof observeForeground> | null>(null);

  const notificationsKey = userId ? `notifications:${userId}` : null;
  const feed = useInfiniteQuery<NotificationItem, NotificationCursor>(
    notificationsKey,
    async (cursor) => {
      const page = await loadNotificationPage(supabase, userId as string, cursor ?? undefined);
      let items = page.items;
      const unreadIds = items.filter(item => !item.is_read).map(item => item.id);
      if (unreadIds.length && foreground.current?.visible()) {
        try {
          await markNotificationsRead(supabase, userId as string, unreadIds);
          void refreshUnread();
          const unread = new Set(unreadIds);
          items = items.map(item => unread.has(item.id) ? { ...item, is_read: true } : item);
        } catch {
          // Leave the rows unread so a later refresh can retry the write.
        }
      }
      return {
        items,
        cursor: page.hasMore ? items.at(-1) ?? null : null,
        hasMore: page.hasMore,
      };
    },
    { staleTime: 30_000 },
  );
  const { refresh, revalidate, loadMore } = feed;

  useFocusEffect(
    useCallback(() => {
      const reload = () => {
        if (!notificationsKey) return;
        invalidateQueries(notificationsKey);
        void refresh();
      };
      const channel = supabase.channel(`notification-inbox:${userId ?? ''}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', ...(userId ? { filter: `recipient_id=eq.${userId}` } : {}) }, reload)
        .subscribe(status => { if (status === 'SUBSCRIBED') void revalidate(); });
      foreground.current = observeForeground(() => { void revalidate(); });
      return () => { foreground.current?.remove(); foreground.current = null; void supabase.removeChannel(channel); };
    }, [notificationsKey, refresh, revalidate, userId]),
  );

  const renderItem = ({ item }: { item: NotificationItem }) => {
    const actor = item.actor;
    const message = t(notificationTextKey(item.type));

    return (
      <Link href={notificationTarget(item) as Href} asChild>
        <TouchableOpacity className={`flex-row items-center p-4 border-b border-border ${item.is_read ? 'bg-background' : 'bg-card'}`}>
          <View className="mr-3 items-center">
            {!item.is_read && <View className="w-2 h-2 rounded-full bg-rose-500 absolute -left-1 top-5 z-10" />}
            <Image 
              source={actor?.avatar_url ? { uri: actor.avatar_url } : require('../../../assets/icon.png')}
              className="w-12 h-12 rounded-full bg-card"
            />
          </View>
          <View className="flex-1">
            <Text className="text-foreground text-base">
              <Text className={item.is_read ? "font-medium" : "font-bold"}>{actor?.username || t('Notifications.someone')} </Text>
              <Text className="text-muted-foreground">{message}</Text>
            </Text>
            <Text className="text-xs text-muted-foreground mt-1">{formatRelativeTime(item.created_at, t, locale)}</Text>
          </View>
        </TouchableOpacity>
      </Link>
    );
  };

  if (feed.loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color={colorScheme === 'dark' ? '#ffffff' : '#000000'} />
      </View>
    );
  }

  const error = feed.error || feed.moreError ? t('Notifications.loadError') : '';

  return (
    <View className="flex-1 bg-background">
      <FlatList
        testID="notification-history"
        data={feed.items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        onRefresh={() => void refresh()} refreshing={feed.refreshing}
        ListHeaderComponent={error ? <TouchableOpacity accessibilityRole="button" onPress={() => void refresh()} className="p-4"><Text className="text-rose-400">{error} {t('Mobile.retry')}</Text></TouchableOpacity> : null}
        ListFooterComponent={feed.hasMore ? <TouchableOpacity accessibilityRole="button" disabled={feed.loadingMore} onPress={() => void loadMore()} className="p-4"><Text className="text-rose-400">{t('Chat.loadOlder')}</Text></TouchableOpacity> : null}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-muted-foreground">{t('Notifications.empty')}</Text>
          </View>
        }
      />
    </View>
  );
}
