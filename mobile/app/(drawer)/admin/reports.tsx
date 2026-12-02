import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { ShieldAlert } from 'lucide-react-native';
import {
  allowedModerationActions,
  checkIsAdmin,
  loadReports,
  REPORT_STATUSES,
  REPORT_TARGET_TYPES,
  updateReportStatus,
  type AdminReportItem,
  type ModerationAction,
  type ReportStatus,
  type ReportTargetType,
} from '@otkr/api';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { useLanguage } from '../../../components/Language';
import { supabase } from '../../../utils/supabase';
import { formatRelativeTime } from '../../../utils/time';

type StatusFilter = 'all' | ReportStatus;
type TargetFilter = 'all' | ReportTargetType;

const STATUS_BADGE_CLASS: Record<ReportStatus, string> = {
  pending: 'bg-amber-500/20 border-amber-500/40',
  reviewed: 'bg-sky-500/20 border-sky-500/40',
  resolved: 'bg-emerald-500/20 border-emerald-500/40',
  rejected: 'bg-zinc-700/60 border-zinc-600',
};

function targetRouteForReport(item: AdminReportItem): Href | null {
  if (!item.target_exists) return null;
  switch (item.target_type) {
    case 'post':
      return `/post/${item.target_id}`;
    case 'comment':
      return item.target_context_id ? `/post/${item.target_context_id}` : null;
    case 'user':
      return item.target_author_username ? `/profile/${item.target_author_username}` : null;
    case 'bottle_template':
      return `/bottles/template/${item.target_id}`;
    case 'ask':
      return item.target_context_id ? `/post/${item.target_context_id}` : null;
  }
}

function availableActionsForReport(item: AdminReportItem): ModerationAction[] {
  const candidates = allowedModerationActions(item.target_type);
  return candidates.filter((action) => {
    if (action === 'resolve_only') return true;
    if (action === 'ban_user') {
      return item.target_exists && (Boolean(item.target_author_id) || item.target_type === 'ask');
    }
    return item.target_exists;
  });
}

export default function AdminReportsScreen() {
  const { t, locale, errorText } = useLanguage();
  const { isAdmin } = useAccountNavigation();
  const router = useRouter();

  const [adminState, setAdminState] = useState<'checking' | 'allowed' | 'denied'>('checking');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [targetFilter, setTargetFilter] = useState<TargetFilter>('all');
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [cursor, setCursor] = useState<{ id: string; created_at: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [modalTarget, setModalTarget] = useState<AdminReportItem | null>(null);
  const [selectedAction, setSelectedAction] = useState<ModerationAction>('resolve_only');
  const [noteDraft, setNoteDraft] = useState('');
  const [submittingModal, setSubmittingModal] = useState(false);

  const generationRef = useRef(0);

  const fetchQueue = useCallback(
    async (
      nextStatus: StatusFilter,
      nextTarget: TargetFilter,
      olderCursor: { id: string; created_at: string } | null = null,
    ) => {
      const epoch = ++generationRef.current;
      try {
        const res = await loadReports(supabase, {
          status: nextStatus === 'all' ? undefined : nextStatus,
          targetType: nextTarget === 'all' ? undefined : nextTarget,
          before: olderCursor,
          size: 30,
        });
        if (epoch !== generationRef.current) return;
        setReports((prev) => (olderCursor ? [...prev, ...res.reports] : res.reports));
        setHasMore(res.hasMore);
        setCursor(res.cursor);
        setError('');
      } catch (err) {
        if (epoch === generationRef.current) {
          setError(errorText(err));
        }
      } finally {
        if (epoch === generationRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [errorText],
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void checkIsAdmin(supabase).then((allowed) => {
        if (!active) return;
        if (!allowed) {
          setAdminState('denied');
          setLoading(false);
          setReports([]);
          return;
        }
        setAdminState('allowed');
        void fetchQueue(statusFilter, targetFilter, null);
      });
      return () => {
        active = false;
        generationRef.current++;
      };
    }, [fetchQueue, statusFilter, targetFilter]),
  );

  const applyFilters = (nextStatus: StatusFilter, nextTarget: TargetFilter) => {
    setStatusFilter(nextStatus);
    setTargetFilter(nextTarget);
    setLoading(true);
    setCursor(null);
    if (adminState === 'allowed') {
      void fetchQueue(nextStatus, nextTarget, null);
    }
  };

  const handleRefresh = () => {
    if (adminState !== 'allowed') return;
    setRefreshing(true);
    void fetchQueue(statusFilter, targetFilter, null);
  };

  const handleLoadMore = () => {
    if (adminState !== 'allowed' || !hasMore || loadingMore || !cursor) return;
    setLoadingMore(true);
    void fetchQueue(statusFilter, targetFilter, cursor);
  };

  const handleQuickAction = async (
    item: AdminReportItem,
    status: 'reviewed' | 'rejected',
    action: 'mark_reviewed' | 'dismiss',
  ) => {
    if (busyId) return;
    setBusyId(item.id);
    try {
      await updateReportStatus(supabase, item.id, status, { action });
      Alert.alert(t('Admin.resolvedNotice'));
      await fetchQueue(statusFilter, targetFilter, null);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setBusyId(null);
    }
  };

  const openResolveModal = (item: AdminReportItem) => {
    const actions = availableActionsForReport(item);
    setModalTarget(item);
    setSelectedAction(actions[0] ?? 'resolve_only');
    setNoteDraft('');
  };

  const handleConfirmModal = async () => {
    if (!modalTarget || submittingModal) return;
    setSubmittingModal(true);
    try {
      await updateReportStatus(supabase, modalTarget.id, 'resolved', {
        action: selectedAction,
        note: noteDraft,
      });
      setModalTarget(null);
      setNoteDraft('');
      Alert.alert(t('Admin.resolvedNotice'));
      await fetchQueue(statusFilter, targetFilter, null);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setSubmittingModal(false);
    }
  };

  if (adminState === 'checking') {
    return (
      <View className="flex-1 bg-background items-center justify-center">
        <ActivityIndicator size="large" color="#fb7185" />
      </View>
    );
  }

  if (adminState === 'denied' && !isAdmin) {
    return (
      <View className="flex-1 bg-background items-center justify-center p-6">
        <ShieldAlert size={40} color="#fb7185" />
        <Text className="text-foreground text-lg font-semibold mt-4 text-center">
          {t('Admin.forbidden')}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => {
            if (router.canGoBack()) router.back();
            else router.replace('/(drawer)/(tabs)');
          }}
          className="mt-6 px-5 py-3 rounded-full bg-card border border-border"
        >
          <Text className="text-foreground font-semibold">{t('Admin.backHome')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (adminState === 'denied') {
    return (
      <View className="flex-1 bg-background items-center justify-center p-6">
        <Text className="text-foreground text-base text-center">{t('Admin.forbidden')}</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <View className="border-b border-border bg-background py-2.5">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, gap: 8 }}>
          {([...REPORT_STATUSES, 'all'] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <TouchableOpacity
                key={st}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => applyFilters(st, targetFilter)}
                className={`px-3.5 py-1.5 rounded-full border ${
                  active ? 'bg-rose-500 border-rose-500' : 'bg-card border-border'
                }`}
              >
                <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-foreground'}`}>
                  {t(st === 'all' ? 'Admin.statusAll' : `Admin.status_${st}`)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingTop: 8 }}
        >
          {(['all', ...REPORT_TARGET_TYPES] as const).map((tt) => {
            const active = targetFilter === tt;
            return (
              <TouchableOpacity
                key={tt}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => applyFilters(statusFilter, tt)}
                className={`px-3 py-1 rounded-full border ${
                  active ? 'bg-zinc-100 border-zinc-100' : 'bg-background border-border'
                }`}
              >
                <Text className={`text-xs font-medium ${active ? 'text-zinc-950' : 'text-muted-foreground'}`}>
                  {t(tt === 'all' ? 'Admin.targetAll' : `Admin.target_${tt}`)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {error ? (
        <TouchableOpacity accessibilityRole="button" onPress={handleRefresh} className="p-4 bg-card border-b border-border">
          <Text className="text-rose-400 text-sm">{error} {t('Retry')}</Text>
        </TouchableOpacity>
      ) : null}

      {loading ? (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator size="large" color="#fb7185" />
        </View>
      ) : (
        <FlatList
          testID="admin-reports-list"
          data={reports}
          keyExtractor={(item) => item.id}
          refreshing={refreshing}
          onRefresh={handleRefresh}
          contentContainerStyle={{ padding: 12, paddingBottom: 40 }}
          ListEmptyComponent={
            <View className="py-16 items-center">
              <Text className="text-muted-foreground">{t('Admin.emptyQueue')}</Text>
            </View>
          }
          ListFooterComponent={
            hasMore ? (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={loadingMore}
                onPress={handleLoadMore}
                className="py-4 items-center"
              >
                <Text className="text-rose-400 font-semibold">
                  {loadingMore ? t('Notifications.loading') : t('Admin.loadMore')}
                </Text>
              </TouchableOpacity>
            ) : null
          }
          renderItem={({ item }) => {
            const route = targetRouteForReport(item);
            const isBusy = busyId === item.id;
            const statusClass = STATUS_BADGE_CLASS[item.status] ?? 'bg-card border-border';

            return (
              <View className="bg-card border border-border rounded-2xl p-4 mb-3">
                <View className="flex-row items-center justify-between mb-2">
                  <View className="flex-row items-center gap-2">
                    <View className="px-2.5 py-0.5 rounded-full bg-background border border-border">
                      <Text className="text-foreground text-xs font-semibold">
                        {t(`Admin.target_${item.target_type}`)}
                      </Text>
                    </View>
                    <View className={`px-2.5 py-0.5 rounded-full border ${statusClass}`}>
                      <Text className="text-foreground text-xs font-semibold">
                        {t(`Admin.status_${item.status}`)}
                      </Text>
                    </View>
                  </View>
                  <Text className="text-muted-foreground text-xs">
                    {formatRelativeTime(item.created_at, t, locale)}
                  </Text>
                </View>

                <Text className="text-foreground font-semibold text-sm mb-1">
                  {t('Admin.reasonLabel', { reason: item.reason })}
                </Text>
                {item.details ? (
                  <Text className="text-muted-foreground text-xs mb-2">
                    {t('Admin.detailsLabel', { details: item.details })}
                  </Text>
                ) : null}

                <Text className="text-muted-foreground text-xs mb-2">
                  {t('Admin.reporterLabel', {
                    username: item.reporter_username || t('Notifications.someone'),
                  })}
                </Text>

                <View className="bg-background border border-border rounded-xl p-3 mb-3">
                  {item.target_type === 'ask' && item.target_is_anonymous ? (
                    <Text className="text-amber-300 text-xs font-medium mb-1">
                      {t('Admin.anonymousAskBadge')}
                    </Text>
                  ) : item.target_author_username ? (
                    <Text className="text-muted-foreground text-xs mb-1">
                      {t('Admin.targetAuthorLabel', { username: item.target_author_username })}
                    </Text>
                  ) : null}

                  {item.target_title ? (
                    <Text className="text-foreground font-semibold text-sm mb-0.5" numberOfLines={1}>
                      {item.target_title}
                    </Text>
                  ) : null}

                  <Text className="text-foreground text-sm" numberOfLines={3}>
                    {item.target_exists
                      ? item.target_preview || t('Admin.targetDeleted')
                      : t('Admin.targetDeleted')}
                  </Text>

                  {route ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => router.push(route)}
                      className="mt-2 self-start"
                    >
                      <Text className="text-rose-400 text-xs font-semibold">{t('Admin.viewTarget')}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {item.resolution_action ? (
                  <View className="mb-3 px-3 py-2 rounded-xl bg-background border border-border">
                    <Text className="text-emerald-400 text-xs font-semibold">
                      {t(`Admin.action_${item.resolution_action}`)}
                    </Text>
                    {item.resolution_note ? (
                      <Text className="text-muted-foreground text-xs mt-0.5">{item.resolution_note}</Text>
                    ) : null}
                  </View>
                ) : null}

                <View className="flex-row flex-wrap gap-2">
                  {item.status === 'pending' ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={isBusy}
                      onPress={() => void handleQuickAction(item, 'reviewed', 'mark_reviewed')}
                      className="px-3 py-2 rounded-xl bg-background border border-border"
                    >
                      <Text className="text-foreground text-xs font-semibold">{t('Admin.markReviewed')}</Text>
                    </TouchableOpacity>
                  ) : null}

                  {item.status !== 'rejected' && item.status !== 'resolved' ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={isBusy}
                      onPress={() => void handleQuickAction(item, 'rejected', 'dismiss')}
                      className="px-3 py-2 rounded-xl bg-background border border-border"
                    >
                      <Text className="text-muted-foreground text-xs font-semibold">{t('Admin.dismissReport')}</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={isBusy}
                    onPress={() => openResolveModal(item)}
                    className="px-3.5 py-2 rounded-xl bg-rose-500"
                  >
                    <Text className="text-white text-xs font-semibold">{t('Admin.resolveActionBtn')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          }}
        />
      )}

      <Modal visible={modalTarget !== null} transparent animationType="fade" onRequestClose={() => setModalTarget(null)}>
        <View className="flex-1 bg-black/75 justify-center px-5">
          <View className="bg-card border border-border rounded-2xl p-5">
            <Text className="text-foreground text-lg font-bold mb-1">{t('Admin.modalTitle')}</Text>
            <Text className="text-muted-foreground text-xs mb-4">{t('Admin.modalDesc')}</Text>

            {modalTarget ? (
              <View className="gap-2 mb-4">
                {availableActionsForReport(modalTarget).map((action) => {
                  const selected = selectedAction === action;
                  return (
                    <TouchableOpacity
                      key={action}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => setSelectedAction(action)}
                      className={`px-3.5 py-2.5 rounded-xl border ${
                        selected ? 'bg-rose-500/20 border-rose-500' : 'bg-background border-border'
                      }`}
                    >
                      <Text className={`text-sm font-medium ${selected ? 'text-rose-300' : 'text-foreground'}`}>
                        {t(`Admin.action_${action}`)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            {selectedAction === 'ban_user' ? (
              <View className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 mb-3">
                <Text className="text-red-300 text-xs">{t('Admin.confirmBanWarning')}</Text>
              </View>
            ) : null}

            <TextInput
              value={noteDraft}
              onChangeText={setNoteDraft}
              placeholder={t('Admin.notePlaceholder')}
              placeholderTextColor="#71717a"
              multiline
              maxLength={1000}
              className="bg-background border border-border rounded-xl p-3 text-foreground text-sm min-h-[72px] mb-4"
            />

            <View className="flex-row justify-end gap-3">
              <TouchableOpacity
                accessibilityRole="button"
                disabled={submittingModal}
                onPress={() => setModalTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-background border border-border"
              >
                <Text className="text-foreground text-sm font-semibold">{t('Post.cancel')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                disabled={submittingModal}
                onPress={() => void handleConfirmModal()}
                className="px-4 py-2.5 rounded-xl bg-rose-500"
              >
                <Text className="text-white text-sm font-semibold">
                  {submittingModal ? t('Notifications.loading') : t('Admin.confirmAction')}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
