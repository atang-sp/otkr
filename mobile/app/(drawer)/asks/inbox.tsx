import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useColorScheme } from 'nativewind';
import * as LucideIcons from 'lucide-react-native';
import {
  blockAnonymousAsker,
  getAskBlocks,
  getInboxAsks,
  getInboxHistory,
  getSentAsks,
  rejectAsk,
  restoreAsk,
  retractAsk,
  unblockAnonymousAsker,
  type AskBlockEntry,
  type InboxHistoryAsk,
  type SentAsk,
} from '@otkr/api';
import type { Database } from '@otkr/types';
import { useLanguage } from '../../../components/Language';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { supabase } from '../../../utils/supabase';
import { useQuery } from '../../../hooks/useQuery';
import { invalidateQueries } from '../../../utils/query-cache';

type PendingAsk = Database['public']['Functions']['get_inbox_asks']['Returns'][number];
type InboxTab = 'pending' | 'answered' | 'rejected' | 'sent';
type BlockModalTarget = { askId: string; preview: string } | null;

const REPORT_REASONS = [
  'harassment',
  'spam',
  'nonconsensual',
  'other',
] as const;

export default function AsksInboxScreen() {
  const { t, errorText } = useLanguage();
  const { colorScheme } = useColorScheme();
  const router = useRouter();

  const { session, refreshUnread } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [tab, setTab] = useState<InboxTab>('pending');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const prefix = `asks:${userId ?? ''}:`;
  const staleTime = 30_000;
  const pending = useQuery<PendingAsk[]>(userId && tab === 'pending' ? `${prefix}pending` : null, () => getInboxAsks(supabase), { staleTime });
  const answered = useQuery<InboxHistoryAsk[]>(userId && tab === 'answered' ? `${prefix}answered` : null, () => getInboxHistory(supabase, 'ANSWERED', { limit: 40, offset: 0 }), { staleTime });
  const rejected = useQuery<InboxHistoryAsk[]>(userId && tab === 'rejected' ? `${prefix}rejected` : null, () => getInboxHistory(supabase, 'REJECTED', { limit: 40, offset: 0 }), { staleTime });
  const sent = useQuery<SentAsk[]>(userId && tab === 'sent' ? `${prefix}sent` : null, () => getSentAsks(supabase, { limit: 40, offset: 0 }), { staleTime });
  const active = tab === 'pending' ? pending : tab === 'answered' ? answered : tab === 'rejected' ? rejected : sent;
  const loading = active.loading;
  const refreshing = active.refreshing;
  const error = active.error ? t('Mobile.p30') : '';
  const refreshTab = active.refresh;
  const effectiveSelected = useMemo(
    () => new Set([...selected].filter(id => pending.data?.some(ask => ask.id === id))),
    [pending.data, selected],
  );

  // Anonymous block & report modal
  const [blockTarget, setBlockTarget] = useState<BlockModalTarget>(null);
  const [reportReason, setReportReason] = useState<string>('');
  const [reportDetails, setReportDetails] = useState('');
  const [blocking, setBlocking] = useState(false);

  // Blocked anonymous senders list modal
  const [blocksModalVisible, setBlocksModalVisible] = useState(false);
  const [askBlocks, setAskBlocks] = useState<AskBlockEntry[]>([]);
  const [loadingBlocks, setLoadingBlocks] = useState(false);

  const switchTab = (nextTab: InboxTab) => {
    if (nextTab === tab) return;
    setTab(nextTab);
  };

  const toggle = (id: string) => setSelected(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const openBlocksModal = async () => {
    setBlocksModalVisible(true);
    setLoadingBlocks(true);
    try {
      const list = await getAskBlocks(supabase);
      setAskBlocks(list);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setLoadingBlocks(false);
    }
  };

  const handleConfirmBlock = async (withReport: boolean) => {
    if (!blockTarget || blocking) return;
    setBlocking(true);
    try {
      const reason = withReport ? (reportReason || 'harassment') : undefined;
      const details = withReport ? reportDetails : undefined;
      const res = await blockAnonymousAsker(supabase, blockTarget.askId, { reason, details });
      setBlockTarget(null);
      setReportReason('');
      setReportDetails('');
      invalidateQueries(prefix);
      void refreshUnread();
      await pending.refresh();
      Alert.alert(
        t('Asks.blockedTitle'),
        res.reported ? t('Asks.blockedAndReportedMsg') : t('Asks.blockedMsg'),
      );
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setBlocking(false);
    }
  };

  const handleUnblockEntry = async (blockId: string) => {
    try {
      await unblockAnonymousAsker(supabase, blockId);
      setAskBlocks(prev => prev.filter(item => item.id !== blockId));
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    }
  };

  const renderPendingItem = ({ item }: { item: PendingAsk }) => (
    <View className="p-4 border-b border-border">
      <TouchableOpacity
        accessibilityRole="checkbox"
        accessibilityState={{ checked: effectiveSelected.has(item.id) }}
        onPress={() => toggle(item.id)}
        className="mb-3"
      >
        <Text className="text-rose-400 mb-2">
          {effectiveSelected.has(item.id) ? '☑' : '☐'} {item.is_anonymous ? t('Anonymous') : item.asker_username || t('User')}
        </Text>
        <Text className="text-foreground text-base">{item.content}</Text>
      </TouchableOpacity>
      <View className="flex-row items-center gap-4">
        <TouchableOpacity
          onPress={() => Alert.alert(t('Dismiss question'), t('Dismiss this question?'), [
            { text: t('Cancel'), style: 'cancel' },
            {
              text: t('Dismiss'),
              style: 'destructive',
              onPress: async () => {
                try {
                  await rejectAsk(supabase, item.id);
                  invalidateQueries(prefix);
                  void refreshUnread();
                  await pending.refresh();
                } catch (err) {
                  Alert.alert(t('Error'), errorText(err));
                }
              },
            },
          ])}
        >
          <Text className="text-muted-foreground py-1.5 text-sm">{t('Dismiss')}</Text>
        </TouchableOpacity>
        {item.is_anonymous && (
          <TouchableOpacity
            onPress={() => {
              setReportReason('harassment');
              setReportDetails('');
              setBlockTarget({ askId: item.id, preview: item.content });
            }}
          >
            <Text className="text-amber-400 py-1.5 text-sm">{t('Asks.blockAnonAction')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  const renderHistoryItem = ({ item }: { item: InboxHistoryAsk }) => (
    <View className="p-4 border-b border-border">
      <Text className="text-rose-400 text-xs mb-1.5">
        {item.is_anonymous ? t('Anonymous') : `@${item.asker_username || t('User')}`}
      </Text>
      <Text className="text-foreground text-base mb-3">{item.content}</Text>
      {tab === 'answered' && item.post_id && (
        <TouchableOpacity onPress={() => router.push(`/post/${item.post_id}`)}>
          <Text className="text-purple-400 text-sm font-semibold">{t('Asks.viewAnswerPost')}</Text>
        </TouchableOpacity>
      )}
      {tab === 'rejected' && (
        <TouchableOpacity
          onPress={async () => {
            try {
              await restoreAsk(supabase, item.id);
              invalidateQueries(prefix);
              void refreshUnread();
              await rejected.refresh();
            } catch (err) {
              Alert.alert(t('Error'), errorText(err));
            }
          }}
        >
          <Text className="text-purple-400 text-sm font-semibold">{t('Asks.restoreAction')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  const renderSentItem = ({ item }: { item: SentAsk }) => {
    const statusLabel = item.status === 'ANSWERED'
      ? t('Asks.statusAnswered')
      : item.status === 'REJECTED'
        ? t('Asks.statusRejected')
        : t('Asks.statusPending');
    const statusClass = item.status === 'ANSWERED'
      ? 'text-emerald-400'
      : item.status === 'REJECTED'
        ? 'text-muted-foreground'
        : 'text-amber-400';

    return (
      <View className="p-4 border-b border-border">
        <View className="flex-row items-center justify-between mb-1.5">
          <TouchableOpacity onPress={() => router.push(`/profile/${item.recipient_username}`)}>
            <Text className="text-foreground font-bold text-sm">
              {t('Asks.toRecipient', { username: item.recipient_username })}
            </Text>
          </TouchableOpacity>
          <Text className={`text-xs font-semibold ${statusClass}`}>{statusLabel}</Text>
        </View>
        <Text className="text-foreground text-base mb-3">{item.content}</Text>
        <View className="flex-row items-center gap-4">
          {item.is_anonymous && (
            <Text className="text-muted-foreground text-xs">{t('Anonymous')}</Text>
          )}
          {item.status === 'ANSWERED' && item.post_id && (
            <TouchableOpacity onPress={() => router.push(`/post/${item.post_id}`)}>
              <Text className="text-purple-400 text-sm font-semibold">{t('Asks.viewAnswerPost')}</Text>
            </TouchableOpacity>
          )}
          {item.status === 'PENDING' && (
            <TouchableOpacity
              onPress={() => Alert.alert(t('Asks.retractTitle'), t('Asks.retractConfirm'), [
                { text: t('Cancel'), style: 'cancel' },
                {
                  text: t('Asks.retractAction'),
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await retractAsk(supabase, item.id);
                      invalidateQueries(prefix);
                      void refreshUnread();
                      await sent.refresh();
                    } catch (err) {
                      Alert.alert(t('Error'), errorText(err));
                    }
                  },
                },
              ])}
            >
              <Text className="text-red-400 text-sm font-semibold">{t('Asks.retractAction')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <View className="flex-1 bg-background">
      {/* Top 4-tab bar + blocked senders management */}
      <View className="border-b border-border px-3 py-2 flex-row items-center justify-between">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
          {(['pending', 'answered', 'rejected', 'sent'] as const).map((key) => {
            const labelKey = key === 'pending' ? 'Asks.tabPending'
              : key === 'answered' ? 'Asks.tabAnswered'
              : key === 'rejected' ? 'Asks.tabRejected'
              : 'Asks.tabSent';
            const active = tab === key;
            return (
              <TouchableOpacity
                key={key}
                onPress={() => switchTab(key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                className={`px-3 py-1.5 rounded-full ${active ? 'bg-rose-500' : 'bg-card border border-border'}`}
              >
                <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-foreground'}`}>{t(labelKey)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <TouchableOpacity onPress={() => void openBlocksModal()} className="p-2" accessibilityLabel={t('Asks.manageAnonBlocks')}>
          <LucideIcons.ShieldBan size={18} color="#a1a1aa" />
        </TouchableOpacity>
      </View>

      {!!error && (
        <TouchableOpacity onPress={() => void refreshTab()} className="p-4">
          <Text accessibilityRole="alert" className="text-red-400">{error} {t('Tap to retry.')}</Text>
        </TouchableOpacity>
      )}

      {tab === 'pending' && (
        <View className="p-4 border-b border-border">
          <TouchableOpacity
            disabled={!effectiveSelected.size}
            onPress={() => router.push({ pathname: '/create', params: { ask_ids: [...effectiveSelected].join(',') } })}
            className={`p-3 rounded-full items-center ${effectiveSelected.size ? 'bg-rose-600' : 'bg-muted'}`}
          >
            <Text className={`font-bold ${effectiveSelected.size ? 'text-white' : 'text-muted-foreground'}`}>
              {t('Chat.answerSelected')} ({effectiveSelected.size})
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator color={colorScheme === 'dark' ? '#ffffff' : '#000000'} />
        </View>
      ) : tab === 'pending' ? (
        <FlatList
          data={pending.data ?? []}
          keyExtractor={item => item.id}
          refreshing={refreshing}
          onRefresh={() => void refreshTab()}
          renderItem={renderPendingItem}
          ListEmptyComponent={<Text className="text-muted-foreground p-8 text-center">{t('No pending questions.')}</Text>}
        />
      ) : tab === 'sent' ? (
        <FlatList
          data={sent.data ?? []}
          keyExtractor={item => item.id}
          refreshing={refreshing}
          onRefresh={() => void refreshTab()}
          renderItem={renderSentItem}
          ListEmptyComponent={<Text className="text-muted-foreground p-8 text-center">{t('Asks.emptyHistory')}</Text>}
        />
      ) : (
        <FlatList
          data={(tab === 'answered' ? answered.data : rejected.data) ?? []}
          keyExtractor={item => item.id}
          refreshing={refreshing}
          onRefresh={() => void refreshTab()}
          renderItem={renderHistoryItem}
          ListEmptyComponent={<Text className="text-muted-foreground p-8 text-center">{t('Asks.emptyHistory')}</Text>}
        />
      )}

      {/* Anonymous Block & Report Modal (identity remains hidden) */}
      <Modal visible={!!blockTarget} transparent animationType="fade" onRequestClose={() => setBlockTarget(null)}>
        <View className="flex-1 bg-black/75 justify-center p-5">
          <View className="bg-card border border-border rounded-3xl p-5">
            <Text className="text-foreground text-lg font-bold mb-1">{t('Asks.blockModalTitle')}</Text>
            <Text className="text-muted-foreground text-xs mb-3">{t('Asks.blockModalDesc')}</Text>
            {!!blockTarget && (
              <View className="bg-muted/50 rounded-xl p-3 mb-3">
                <Text className="text-foreground text-xs" numberOfLines={2}>{blockTarget.preview}</Text>
              </View>
            )}
            <Text className="text-foreground text-xs font-semibold mb-2">{t('Asks.reportReasonLabel')}</Text>
            <View className="flex-row flex-wrap gap-2 mb-3">
              {REPORT_REASONS.map(reason => (
                <TouchableOpacity
                  key={reason}
                  onPress={() => setReportReason(reason)}
                  className={`px-3 py-1.5 rounded-full border ${reportReason === reason ? 'bg-amber-500/20 border-amber-500' : 'bg-background border-border'}`}
                >
                  <Text className={`text-xs ${reportReason === reason ? 'text-amber-300 font-semibold' : 'text-muted-foreground'}`}>
                    {t(`Asks.reason_${reason}`)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              value={reportDetails}
              onChangeText={setReportDetails}
              placeholder={t('Asks.reportDetailsPlaceholder')}
              placeholderTextColor="#71717a"
              maxLength={300}
              multiline
              className="bg-background border border-border rounded-xl p-3 text-foreground text-xs mb-4"
              style={{ minHeight: 68, textAlignVertical: 'top' }}
            />
            <View className="gap-2">
              <TouchableOpacity
                disabled={blocking}
                onPress={() => void handleConfirmBlock(true)}
                className="bg-red-600 py-3 rounded-xl items-center"
              >
                <Text className="text-white font-bold text-sm">{t('Asks.blockAndReportBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={blocking}
                onPress={() => void handleConfirmBlock(false)}
                className="bg-amber-500/20 border border-amber-500/40 py-3 rounded-xl items-center"
              >
                <Text className="text-amber-300 font-bold text-sm">{t('Asks.blockOnlyBtn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity disabled={blocking} onPress={() => setBlockTarget(null)} className="py-2 items-center">
                <Text className="text-muted-foreground text-sm">{t('Cancel')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Anonymous Block Management Modal */}
      <Modal visible={blocksModalVisible} transparent animationType="slide" onRequestClose={() => setBlocksModalVisible(false)}>
        <View className="flex-1 bg-black/75 justify-end">
          <View className="bg-card border-t border-border rounded-t-3xl p-5 max-h-[75%]">
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-foreground text-lg font-bold">{t('Asks.manageAnonBlocks')}</Text>
              <TouchableOpacity onPress={() => setBlocksModalVisible(false)} className="p-2">
                <LucideIcons.X size={20} color="#a1a1aa" />
              </TouchableOpacity>
            </View>
            <Text className="text-muted-foreground text-xs mb-3">{t('Asks.anonBlocksHint')}</Text>
            {loadingBlocks ? (
              <ActivityIndicator color="#9370DB" className="my-8" />
            ) : (
              <ScrollView>
                {askBlocks.length === 0 ? (
                  <Text className="text-muted-foreground text-center py-8 text-sm">{t('Asks.noAnonBlocks')}</Text>
                ) : askBlocks.map(entry => (
                  <View key={entry.id} className="flex-row items-center justify-between py-3 border-b border-border/60">
                    <View className="flex-1 pr-3">
                      <Text className="text-foreground text-sm" numberOfLines={2}>{entry.source_preview || t('Anonymous')}</Text>
                      <Text className="text-muted-foreground text-[11px] mt-0.5">{entry.created_at.slice(0, 10)}</Text>
                    </View>
                    <TouchableOpacity onPress={() => void handleUnblockEntry(entry.id)} className="bg-muted px-3 py-1.5 rounded-full">
                      <Text className="text-foreground text-xs font-semibold">{t('Asks.unblockAnonBtn')}</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
