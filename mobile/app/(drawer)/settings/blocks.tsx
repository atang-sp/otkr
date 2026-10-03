import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Image } from 'react-native';
import { useCallback, useRef, useState } from 'react';
import { supabase } from '../../../utils/supabase';
import { useFocusEffect } from 'expo-router';
import { getBlocks, unblockUser, type OwnBlock } from '@otkr/api';
import { useAccountNavigation } from '../../../components/AccountNavigation';

export default function BlocksScreen() {
  const { t, errorText } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id;
  const [blocks, setBlocks] = useState<OwnBlock[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  const owner = useRef<string | null>(null);

  const fetchBlocks = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true); setLoadError(false); setError('');
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== userId) throw new Error('Please sign in again.');
      const data = await getBlocks(supabase, user.id);
      if (request !== generation.current) return;
      owner.current = user.id; setBlocks(data);
    } catch {
      if (request === generation.current) setLoadError(true);
    } finally { if (request === generation.current) setLoading(false); }
  }, [userId]);

  useFocusEffect(useCallback(() => {
    owner.current = null; busy.current = false;
    setBlocks([]); setPendingId(null);
    void fetchBlocks();
    return () => { generation.current++; owner.current = null; };
  }, [fetchBlocks]));

  const handleUnblock = async (blockedId: string) => {
    if (busy.current || !owner.current || loadError) return;
    busy.current = true; setPendingId(blockedId); setError('');
    const request = generation.current, account = owner.current;
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== account) throw new Error('Please sign in again.');
      if (request !== generation.current) return;
      await unblockUser(supabase, user.id, blockedId);
      if (request === generation.current) setBlocks(previous => previous.filter(item => item.blocked_id !== blockedId));
    } catch (cause) { if (request === generation.current) setError(errorText(cause)); }
    finally { if (request === generation.current) { busy.current = false; setPendingId(null); } }
  };

  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white" /></View>;
  if (loadError) return <View className="flex-1 bg-background justify-center items-center p-6">
    <Text testID="blocks-load-error" className="text-red-400">{t('Loading failed. Please retry.')}</Text>
    <TouchableOpacity accessibilityRole="button" onPress={() => void fetchBlocks()} className="p-4"><Text className="text-foreground">{t('Retry')}</Text></TouchableOpacity>
  </View>;

  return <View className="flex-1 bg-background">
    {error && <Text testID="blocks-operation-error" accessibilityRole="alert" className="p-4 text-red-400">{error}</Text>}
    <FlatList data={blocks} extraData={pendingId} keyExtractor={item => item.blocked_id} renderItem={({ item }) => (
      <View testID={'blocked-user-' + item.blocked_id} className="flex-row items-center p-4 border-b border-border">
        {item.blocked.avatar_url ? <Image source={{ uri: item.blocked.avatar_url }} className="w-10 h-10 rounded-full mr-3 bg-card" /> :
          <View className="w-10 h-10 rounded-full mr-3 bg-card items-center justify-center"><Text className="text-foreground">{item.blocked.username.charAt(0).toUpperCase()}</Text></View>}
        <View className="flex-1"><Text className="text-foreground font-bold">@{item.blocked.username}</Text></View>
        <TouchableOpacity accessibilityRole="button" disabled={pendingId !== null} className="bg-muted px-3 py-1.5 rounded-full" onPress={() => void handleUnblock(item.blocked_id)}>
          <Text className="text-foreground font-bold text-sm">{t(pendingId === item.blocked_id ? 'Settings.unblocking' : 'Unblock')}</Text>
        </TouchableOpacity>
      </View>
    )} ListEmptyComponent={<View className="py-20 items-center"><Text className="text-muted-foreground">{t('No blocked users.')}</Text></View>} />
  </View>;
}
