import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, ActivityIndicator, Image, TouchableOpacity } from 'react-native';
import { useState, useCallback, useRef } from 'react';
import { supabase } from '../../../utils/supabase';
import { Link, type Href } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { markNotificationsRead, notificationTarget, notificationTextKey, loadNotificationPage, mergeMessages, type NotificationItem } from '@otkr/api';
import { useFocusEffect } from 'expo-router';
import { observeForeground } from '../../../utils/foreground';
import { formatRelativeTime } from '../../../utils/time';

export default function NotificationsScreen() {
  const { t, locale } = useLanguage();
  const { colorScheme } = useColorScheme();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const snapshot = useRef<NotificationItem[]>([]);
  const active = useRef(false);
  const generation = useRef(0);
  const foreground = useRef<ReturnType<typeof observeForeground> | null>(null);

  const fetchNotifications = useCallback(async (older = false) => {
    const request = ++generation.current;
    setBusy(true);
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw new Error('Authentication unavailable');
      const next: NotificationItem[] = [];
      let page;
      do {
        page = await loadNotificationPage(supabase, user.id, older ? snapshot.current.at(-1) : next.at(-1));
        if (!active.current || request !== generation.current) return;
        next.push(...page.items);
      } while (!older && page.hasMore && next.length < snapshot.current.length);
      snapshot.current = older ? mergeMessages(snapshot.current, next, true) : next;
      setNotifications(snapshot.current); setHasMore(page.hasMore); setError('');
      if (foreground.current?.visible()) {
        await markNotificationsRead(supabase, user.id, next.filter(item => !item.is_read).map(item => item.id));
      }
    } catch { if (active.current && request === generation.current) setError(t('Notifications.loadError')); }
    finally { if (active.current && request === generation.current) { setLoading(false); setBusy(false); } }
  }, [t]);

  useFocusEffect(
    useCallback(() => {
      active.current = true;
      void fetchNotifications();
      const channel = supabase.channel('notification-inbox').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => { void fetchNotifications(); }).subscribe(status => { if (status === 'SUBSCRIBED') void fetchNotifications(); if (active.current && ['CHANNEL_ERROR','TIMED_OUT'].includes(status)) setError(t('Notifications.loadError'));  });
      foreground.current = observeForeground(() => { void fetchNotifications(); });
      return () => { active.current = false; generation.current++; foreground.current?.remove(); foreground.current = null; void supabase.removeChannel(channel); };
    }, [fetchNotifications, t])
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

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color={colorScheme === 'dark' ? '#ffffff' : '#000000'} />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <FlatList
        testID="notification-history"
        data={notifications}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        onRefresh={() => void fetchNotifications()} refreshing={busy}
        ListHeaderComponent={error ? <TouchableOpacity accessibilityRole="button" onPress={() => void fetchNotifications()} className="p-4"><Text className="text-rose-400">{error} {t('Mobile.retry')}</Text></TouchableOpacity> : null}
        ListFooterComponent={hasMore ? <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => void fetchNotifications(true)} className="p-4"><Text className="text-rose-400">{t('Chat.loadOlder')}</Text></TouchableOpacity> : null}
        ListEmptyComponent={
          <View className="py-10 items-center">
            <Text className="text-muted-foreground">{t('Notifications.empty')}</Text>
          </View>
        }
      />
    </View>
  );
}
