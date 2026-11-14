import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, ActivityIndicator, TouchableOpacity, Alert } from 'react-native';
import { useState, useCallback } from 'react';
import { supabase } from '../../../utils/supabase';
import { useFocusEffect, useRouter } from 'expo-router';
import { useColorScheme } from 'nativewind';
import { rejectAsk, getInboxAsks } from '@otkr/api';
import type { Database } from '@otkr/types';

type Ask = Database['public']['Functions']['get_inbox_asks']['Returns'][number];
export default function AsksInboxScreen() {
  const { t, errorText } = useLanguage();
  const { colorScheme } = useColorScheme();
  const [asks, setAsks] = useState<Ask[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const router = useRouter();
  const fetchAsks = useCallback(async () => {
    setError('');
    try {
      const data = await getInboxAsks(supabase);
      setAsks(data || []);
      setSelected(previous => new Set([...previous].filter(id => data?.some(ask => ask.id === id))));
    } catch { setError('Mobile.p30'); }
    finally { setLoading(false); setRefreshing(false); }
  }, [t]);
  useFocusEffect(useCallback(() => { void fetchAsks(); }, [fetchAsks]));
  const toggle = (id: string) => setSelected(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  if (loading) return <View className="flex-1 justify-center items-center bg-background"><ActivityIndicator color={colorScheme === 'dark' ? '#ffffff' : '#000000'} /></View>;
  return <View className="flex-1 bg-background">
    {!!error && <TouchableOpacity onPress={() => void fetchAsks()} className="p-4"><Text accessibilityRole="alert" className="text-red-400">{errorText(error)} {t("Tap to retry.")}</Text></TouchableOpacity>}
    <View className="p-4 border-b border-border"><TouchableOpacity disabled={!selected.size} onPress={() => router.push({ pathname: '/create', params: { ask_ids: [...selected].join(',') } })} className="bg-rose-600 p-3 rounded-full items-center"><Text className="text-white font-bold">{t("Chat.answerSelected")} ({selected.size})</Text></TouchableOpacity></View>
    <FlatList data={asks} keyExtractor={ask => ask.id} refreshing={refreshing} onRefresh={() => { setRefreshing(true); void fetchAsks(); }} renderItem={({ item }) => <View className="p-4 border-b border-border">
      <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: selected.has(item.id) }} onPress={() => toggle(item.id)} className="mb-3">
        <Text className="text-rose-400 mb-2">{selected.has(item.id) ? "☑" : "☐"} {item.is_anonymous ? t("Anonymous") : item.asker_username || t("User")}</Text>
        <Text className="text-foreground text-lg">{item.content}</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => Alert.alert(t("Dismiss question"), t("Dismiss this question?"), [{ text: t("Cancel"), style: 'cancel' }, { text: t("Dismiss"), style: 'destructive', onPress: async () => {
        try { await rejectAsk(supabase, item.id); await fetchAsks(); }
        catch (error) { Alert.alert(t("Error"), errorText(error)); }
      } }])}><Text className="text-muted-foreground p-2">{t("Dismiss")}</Text></TouchableOpacity>
    </View>} ListEmptyComponent={<Text className="text-muted-foreground p-8 text-center">{t("No pending questions.")}</Text>} />
  </View>;
}
