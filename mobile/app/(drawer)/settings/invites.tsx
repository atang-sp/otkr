import { useLanguage } from '../../../components/Language';
import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../../utils/supabase';
import { formatDate } from '../../../utils/time';
import { Stack, Link } from 'expo-router';
import { Copy, Link2, Share2 } from 'lucide-react-native';
import * as Clipboard from 'expo-clipboard';
import { getInvites, createInviteCode, MAX_UNUSED_INVITES, getProfileWithInviter } from '@otkr/api';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { useQuery } from '../../../hooks/useQuery';
import { invalidateQueries } from '../../../utils/query-cache';
import { inviteShareUrl } from '../../../utils/share-links';
import { copyShareLink, shareContent } from '../../../utils/share';

export default function InvitesScreen() {
  const { t, locale } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const invitesKey = userId ? `invites:${userId}` : null;
  const invites = useQuery(invitesKey, async () => {
    const [list, profileWithInviter] = await Promise.all([
      getInvites(supabase, userId as string),
      getProfileWithInviter(supabase, userId as string),
    ]);
    return { list, inviter: profileWithInviter.invited_by_profile };
  }, { staleTime: 30_000 });
  const unused = (invites.data?.list ?? []).filter(item => !item.used_by).length;

  const generate = async () => {
    if (busy || !userId || unused >= MAX_UNUSED_INVITES) return;
    setBusy(true); setError('');
    try {
      await createInviteCode(supabase);
      if (invitesKey) invalidateQueries(invitesKey);
      await invites.refresh();
    } catch {
      setError(t('Invites.failure'));
    } finally {
      setBusy(false);
    }
  };
  const copy = async (code: string) => {
    try { await Clipboard.setStringAsync(code); Alert.alert(t('Copied'), t('Invite code copied to clipboard')); }
    catch { Alert.alert(t('Error'), t('Failed to copy')); }
  };
  const shareInvite = async (code: string) => {
    const url = inviteShareUrl(code);
    const outcome = await shareContent({
      title: t('Invites.share'),
      message: t('Invites.shareMessage', { code, url }),
      url,
    });
    if (outcome === 'copied') Alert.alert(t('Share.linkCopiedTitle'), url);
    else if (outcome === 'failed') Alert.alert(t('Error'), t('Share.shareFailed'));
  };
  const copyInviteLink = async (code: string) => {
    const url = inviteShareUrl(code);
    if (await copyShareLink(url)) Alert.alert(t('Share.linkCopiedTitle'), url);
    else Alert.alert(t('Error'), t('Parity.copyFailed'));
  };

  if (invites.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white" /></View>;
  const inviter = invites.data?.inviter ?? null;
  const loadError = invites.error ? t('Mobile.p30') : '';
  return <View className="flex-1 bg-background">
    <Stack.Screen options={{ headerRight: () => <TouchableOpacity testID="invite-generate" disabled={busy || unused >= MAX_UNUSED_INVITES} onPress={() => void generate()} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' }}><Text className="text-rose-500 font-bold">{t(busy ? 'Loading...' : '生成')}</Text></TouchableOpacity> }} />
    <FlatList data={invites.data?.list ?? []} keyExtractor={item => item.id}
      ListHeaderComponent={<View className="p-4">
        <Text className="text-foreground font-bold mb-2">{t('Invites.limit', { count: MAX_UNUSED_INVITES })}</Text>
        <Text className="text-muted-foreground mb-4">{t('Invites.communityRule')}</Text>
        <Text className="text-muted-foreground mb-1">{t('Invites.invitedBy')}</Text>
        {inviter ? (
          <Link href={'/profile/' + inviter.username} asChild>
            <TouchableOpacity testID="inviter-link" accessibilityRole="link" className="py-1 self-start">
              <Text className="text-rose-400">@{inviter.username}</Text>
            </TouchableOpacity>
          </Link>
        ) : <Text className="text-foreground py-1">{t('Invites.seed')}</Text>}
        {!!(error || loadError) && <TouchableOpacity accessibilityRole="button" onPress={() => void invites.refresh()}><Text className="text-rose-400 p-2">{error || loadError} {t('Mobile.retry')}</Text></TouchableOpacity>}
      </View>}
      renderItem={({ item }) => <View className="p-4 border-b border-border">
        <View className="flex-row items-center justify-between">
          <TouchableOpacity testID={'invite-code-' + item.code} onPress={() => void copy(item.code)} className="flex-row items-center">
            <Text className={'font-mono text-lg font-bold ' + (item.used_by ? 'text-muted-foreground line-through' : 'text-foreground')}>{item.code}</Text>
            <Copy size={16} color="#9ca3af" style={{ marginLeft: 8 }} />
          </TouchableOpacity>
          {item.used_by ? <Text className="text-muted-foreground">{t('Used')}</Text> : null}
        </View>
        {item.used_by_profile && (
          <Link href={'/profile/' + item.used_by_profile.username} asChild>
            <TouchableOpacity testID={'invited-user-' + item.used_by_profile.username} accessibilityRole="link" className="mt-2 self-start">
              <Text className="text-rose-400">{t('Invites.invitedUser')} @{item.used_by_profile.username}</Text>
            </TouchableOpacity>
          </Link>
        )}
        {!item.used_by && (
          <View className="flex-row gap-2 mt-3">
            <TouchableOpacity testID={'invite-share-' + item.code} accessibilityRole="button" onPress={() => void shareInvite(item.code)} className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-rose-500 py-2.5">
              <Share2 size={15} color="#fff" />
              <Text className="text-white text-sm font-semibold">{t('Invites.share')}</Text>
            </TouchableOpacity>
            <TouchableOpacity testID={'invite-copy-link-' + item.code} accessibilityRole="button" onPress={() => void copyInviteLink(item.code)} className="flex-1 flex-row items-center justify-center gap-1.5 rounded-xl bg-card border border-border py-2.5">
              <Link2 size={15} color="#fb7185" />
              <Text className="text-rose-400 text-sm font-semibold">{t('Invites.copyLink')}</Text>
            </TouchableOpacity>
          </View>
        )}
        <Text className="text-muted-foreground text-xs mt-2">{formatDate(item.created_at, locale)}</Text>
      </View>}
      ListEmptyComponent={<Text className="text-muted-foreground p-8 text-center">{t('Invites.empty')}</Text>} />
  </View>;
}
