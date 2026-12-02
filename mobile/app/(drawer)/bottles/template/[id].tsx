import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import type { Database } from '@otkr/types';
import {
  getBottleTemplate,
  getSavedBottle,
  getTemplateRespondents,
  submitReport,
  bottleAnswers,
  bottleCompatibility,
  bottleSections,
} from '@otkr/api';
import { supabase } from '../../../../utils/supabase';
import { useLanguage } from '../../../../components/Language';
import { bottleText, shouldLocalizeBottleTemplate } from '../../../../utils/preference-bottles';
import { localizeRole } from '../../../../utils/profile-labels';
import BottleComparisonModal from '../../../../components/BottleComparisonModal';

type Template = Database['public']['Tables']['bottle_templates']['Row'];
type Respondent = Database['public']['Functions']['get_template_respondents']['Returns'][number];

export default function BottleTemplateDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, errorText } = useLanguage();
  const router = useRouter();
  const [template, setTemplate] = useState<Template | null>(null);
  const [viewerAnswers, setViewerAnswers] = useState<Record<string, number>>({});
  const [respondents, setRespondents] = useState<Respondent[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [compareTarget, setCompareTarget] = useState<Respondent | null>(null);

  const loadInitial = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError('');
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const [tmpl, respList, myBottle] = await Promise.all([
        getBottleTemplate(supabase, id),
        getTemplateRespondents(supabase, id, { limit: 20, offset: 0 }),
        user ? getSavedBottle(supabase, user.id, id) : Promise.resolve(null),
      ]);
      setTemplate(tmpl);
      setRespondents(respList);
      setHasMore(respList.length >= 20);
      setViewerAnswers(myBottle ? bottleAnswers(myBottle.answers, tmpl.schema) : {});
    } catch {
      setError('Mobile.p30');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => {
    void loadInitial();
  }, [loadInitial]));

  const loadMore = async () => {
    if (!id || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const more = await getTemplateRespondents(supabase, id, { limit: 20, offset: respondents.length });
      setRespondents(prev => [...prev, ...more]);
      setHasMore(more.length >= 20);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setLoadingMore(false);
    }
  };

  const handleReportTemplate = () => {
    if (!template) return;
    Alert.alert(t('Bottle.reportTemplate'), t('Bottle.reportTemplateConfirm'), [
      { text: t('Cancel'), style: 'cancel' },
      {
        text: t('Bottle.reportTemplate'),
        style: 'destructive',
        onPress: async () => {
          try {
            await submitReport(supabase, 'bottle_template', template.id, 'inappropriate_template');
            Alert.alert(t('Bottle.reportSubmitted'));
          } catch (err) {
            Alert.alert(t('Error'), errorText(err));
          }
        },
      },
    ]);
  };

  const localize = template ? shouldLocalizeBottleTemplate(template) : false;
  const title = template ? (localize ? bottleText(t, template.title) : template.title) : '';
  const hasViewerBottle = useMemo(() => Object.keys(viewerAnswers).length > 0, [viewerAnswers]);

  if (loading) {
    return (
      <View className="flex-1 bg-background items-center justify-center">
        <ActivityIndicator size="large" color="#9370DB" />
      </View>
    );
  }

  if (error || !template) {
    return (
      <View className="flex-1 bg-background items-center justify-center p-6">
        <Text className="text-muted-foreground mb-4">{t(error || 'Parity.unavailable')}</Text>
        <TouchableOpacity onPress={() => void loadInitial()} className="p-3">
          <Text className="text-purple-400">{t('重新加载')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ padding: 16, paddingBottom: 64 }}>
      <View className="bg-card border border-border rounded-2xl p-5 mb-5">
        <View className="flex-row items-center justify-between mb-2">
          <View className="flex-row items-center">
            <LucideIcons.Users size={14} color="#a1a1aa" />
            <Text className="text-muted-foreground text-xs ml-1.5">{t('Bottle.usageCount', { count: template.usage_count ?? 0 })}</Text>
          </View>
          {!!template.creator_id && (
            <TouchableOpacity onPress={handleReportTemplate} className="p-1">
              <Text className="text-muted-foreground text-xs">{t('Bottle.reportTemplate')}</Text>
            </TouchableOpacity>
          )}
        </View>
        <Text className="text-foreground text-2xl font-bold mb-2">{title}</Text>
        {!!template.description && (
          <Text className="text-muted-foreground text-sm mb-4">{localize ? bottleText(t, template.description) : template.description}</Text>
        )}

        <View className="mb-4">
          {bottleSections(template.schema).map((sec, idx) => (
            <View key={idx} className="mb-2">
              <Text className="text-foreground text-xs font-semibold mb-1">{localize ? bottleText(t, sec.section_name) : sec.section_name}</Text>
              <Text className="text-muted-foreground text-xs" numberOfLines={2}>
                {sec.labels.map(label => localize ? bottleText(t, label) : label).join(' · ')}
              </Text>
            </View>
          ))}
        </View>

        <View className="flex-row gap-2">
          <TouchableOpacity onPress={() => router.push(`/bottles/${template.id}`)} className="flex-1 bg-purple-600 py-3 rounded-xl items-center">
            <Text className="text-white font-bold text-sm">{hasViewerBottle ? t('编辑我的喜好 →') : t('填写喜好瓶子 →')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.push({ pathname: '/bottles/template-editor', params: { fork: template.id } })} className="bg-muted px-4 py-3 rounded-xl flex-row items-center justify-center">
            <LucideIcons.GitFork size={14} color="#fafafa" />
            <Text className="text-foreground font-semibold text-sm ml-1.5">{t('Bottle.forkTemplate')}</Text>
          </TouchableOpacity>
        </View>
      </View>

      <Text className="text-foreground text-lg font-bold mb-3">{t('Bottle.respondentsHeading')}</Text>
      {respondents.length === 0 ? (
        <View className="bg-card border border-border rounded-2xl p-6 items-center">
          <Text className="text-muted-foreground text-sm">{t('Bottle.noRespondents')}</Text>
        </View>
      ) : (
        respondents.map((item) => {
          const itemAnswers = bottleAnswers(item.answers, template.schema);
          const match = hasViewerBottle ? bottleCompatibility(itemAnswers, viewerAnswers) : null;
          return (
            <View key={item.user_id} className="bg-card border border-border rounded-2xl p-4 mb-3 flex-row items-center justify-between">
              <TouchableOpacity
                onPress={() => router.push(`/profile/${item.username}`)}
                className="flex-row items-center flex-1 mr-3"
              >
                <Image
                  source={item.avatar_url ? { uri: item.avatar_url } : require('../../../../assets/icon.png')}
                  style={{ width: 42, height: 42, borderRadius: 21 }}
                  contentFit="cover"
                />
                <View className="ml-3 flex-1">
                  <View className="flex-row items-center gap-2">
                    <Text className="text-foreground font-bold" numberOfLines={1}>@{item.username}</Text>
                    {item.is_pinned && (
                      <LucideIcons.Pin size={12} color="#c084fc" />
                    )}
                  </View>
                  <Text className="text-muted-foreground text-xs" numberOfLines={1}>
                    {[localizeRole(t, item.role), item.location_region].filter(Boolean).join(' · ') || t('Bottle.filledTemplate')}
                  </Text>
                </View>
              </TouchableOpacity>
              <View className="flex-row items-center gap-2">
                {match && match.percentage !== null && (
                  <View className="bg-rose-500/15 border border-rose-500/30 px-2.5 py-1 rounded-full">
                    <Text className="text-rose-300 text-xs font-bold">{match.percentage}%</Text>
                  </View>
                )}
                <TouchableOpacity
                  onPress={() => setCompareTarget(item)}
                  className="bg-purple-600/20 border border-purple-500/30 px-3 py-1.5 rounded-full"
                >
                  <Text className="text-purple-300 text-xs font-semibold">{t('Bottle.compareAction')}</Text>
                </TouchableOpacity>
              </View>
            </View>
          );
        })
      )}

      {hasMore && (
        <TouchableOpacity disabled={loadingMore} onPress={() => void loadMore()} className="py-4 items-center">
          <Text className="text-purple-400 font-semibold">{loadingMore ? t('Loading...') : t('Feed.loadMore')}</Text>
        </TouchableOpacity>
      )}

      {compareTarget && (
        <BottleComparisonModal
          visible={!!compareTarget}
          onClose={() => setCompareTarget(null)}
          title={title}
          targetUsername={compareTarget.username}
          ownerAnswers={bottleAnswers(compareTarget.answers, template.schema)}
          viewerAnswers={viewerAnswers}
          color={compareTarget.color_hex || '#9370DB'}
          localizeLabels={localize}
          onFillOrCompare={() => {
            setCompareTarget(null);
            router.push(`/bottles/${template.id}`);
          }}
          onAskAboutBottle={() => {
            const uname = compareTarget.username;
            setCompareTarget(null);
            router.push({ pathname: '/profile/[username]/ask', params: { username: uname, context: title } });
          }}
        />
      )}
    </ScrollView>
  );
}
