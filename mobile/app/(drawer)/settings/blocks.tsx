import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Image } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../../utils/supabase';
import { getBlocks, unblockUser, type OwnBlock } from '@otkr/api';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { useQuery } from '../../../hooks/useQuery';
import { invalidateQueries, peekQuery, setQueryData } from '../../../utils/query-cache';

export default function BlocksScreen() {
  const { t, errorText } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id;
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const blocksKey = userId ? `blocks:${userId}` : null;
  const blocks = useQuery<OwnBlock[]>(blocksKey, () => getBlocks(supabase, userId as string), { staleTime: 30_000 });

  const handleUnblock = async (blockedId: string) => {
    if (!userId || !blocksKey || pendingId !== null) return;
    setPendingId(blockedId); setError('');
    try {
      await unblockUser(supabase, userId, blockedId);
      const current = peekQuery<OwnBlock[]>(blocksKey);
      if (current) setQueryData(blocksKey, current.filter(item => item.blocked_id !== blockedId));
      invalidateQueries(blocksKey);
      invalidateQueries('feed:');
      invalidateQueries('tag:');
      invalidateQueries('profile:');
    } catch (cause) { setError(errorText(cause)); }
    finally { setPendingId(null); }
  };

  if (blocks.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white" /></View>;
  if (blocks.error) return <View className="flex-1 bg-background justify-center items-center p-6">
    <Text testID="blocks-load-error" className="text-red-400">{t('Loading failed. Please retry.')}</Text>
    <TouchableOpacity accessibilityRole="button" onPress={() => void blocks.refresh()} className="p-4"><Text className="text-foreground">{t('Retry')}</Text></TouchableOpacity>
  </View>;

  return <View className="flex-1 bg-background">
    {error && <Text testID="blocks-operation-error" accessibilityRole="alert" className="p-4 text-red-400">{error}</Text>}
    <FlatList data={blocks.data ?? []} extraData={pendingId} keyExtractor={item => item.blocked_id} renderItem={({ item }) => (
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
