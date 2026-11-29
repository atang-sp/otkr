import { useLanguage } from './Language';
import { useCallback, useMemo, useState } from 'react';
import { Alert, View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import type { Database } from '@otkr/types';
import { supabase } from '../utils/supabase';
import BottlePoster from './BottlePoster';
import ShareBottleModal from './ShareBottleModal';
import { bottleAnswers, bottleSections, bottleText, shouldLocalizeBottleTemplate } from '../utils/preference-bottles';
import {
  getBottleTemplateCatalog,
  getUserBottlesWithTemplates,
  getBottleShareStatus,
  pinUserBottle,
  getProfile,
  getRegionUserCount,
  type BottleTemplateCatalogItem,
} from '@otkr/api';

type SavedBottle = Database['public']['Tables']['user_bottles']['Row'];
type TemplateSubTab = 'all' | 'official' | 'popular' | 'created';

export default function PreferenceBottlesScreen() {
  const { t, errorText } = useLanguage();
  const router = useRouter();
  const [templates, setTemplates] = useState<BottleTemplateCatalogItem[]>([]);
  const [saved, setSaved] = useState<SavedBottle[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [tab, setTab] = useState<'templates' | 'mine'>('templates');
  const [subTab, setSubTab] = useState<TemplateSubTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [sharedPosts, setSharedPosts] = useState<Map<string, string>>(new Map());
  const [shareTarget, setShareTarget] = useState<{ id: string; title: string } | null>(null);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [regionTag, setRegionTag] = useState<{ region: string; count: number } | undefined>();

  useFocusEffect(useCallback(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth.user) throw new Error("Mobile.p32");
        const [savedResult, templateData] = await Promise.all([
          getUserBottlesWithTemplates(supabase, auth.user.id),
          getBottleTemplateCatalog(supabase),
        ]);
        if (active) {
          setUserId(auth.user.id);
          setTemplates(templateData);
          setSaved(savedResult ?? []);
          const shared = await getBottleShareStatus(supabase, (savedResult ?? []).map(b => b.id));
          if (active) setSharedPosts(shared);
          const profile = await getProfile(supabase, auth.user.id);
          if (active && profile.location_region) {
            const count = await getRegionUserCount(supabase, profile.location_region);
            if (active) setRegionTag({ region: profile.location_region, count });
          }
        }
      } catch {
        if (active) setError('Mobile.p30');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [reload]));

  const filteredTemplates = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    let list = templates.filter(tpl => !tpl.archived_at);
    if (subTab === 'official') list = list.filter(tpl => !tpl.creator_id);
    else if (subTab === 'created') list = list.filter(tpl => tpl.creator_id === userId);
    else if (subTab === 'popular') {
      list = [...list].sort((a, b) => (b.usage_count ?? 0) - (a.usage_count ?? 0));
    }

    if (query) {
      list = list.filter((tpl) => {
        const localize = shouldLocalizeBottleTemplate(tpl);
        const title = (localize ? bottleText(t, tpl.title) : tpl.title).toLowerCase();
        const desc = tpl.description ? (localize ? bottleText(t, tpl.description) : tpl.description).toLowerCase() : '';
        const creator = tpl.creator?.username?.toLowerCase() ?? '';
        const labels = bottleSections(tpl.schema)
          .flatMap(sec => [sec.section_name, ...sec.labels])
          .map(key => (localize ? bottleText(t, key) : key).toLowerCase());
        return title.includes(query) || desc.includes(query) || creator.includes(query) || labels.some(item => item.includes(query));
      });
    }
    return list;
  }, [templates, subTab, userId, searchQuery, t]);

  const handleTogglePin = async (bottle: SavedBottle) => {
    if (pinningId) return;
    setPinningId(bottle.id);
    try {
      await pinUserBottle(supabase, bottle.is_pinned ? null : bottle.id);
      setReload(value => value + 1);
    } catch (err) {
      Alert.alert(t('Error'), errorText(err));
    } finally {
      setPinningId(null);
    }
  };

  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ padding: 16, paddingBottom: 96 }} keyboardShouldPersistTaps="handled">
      <Text className="text-foreground text-3xl font-bold mb-2">{t("SP 喜好瓶子")}</Text>
      <Text className="text-muted-foreground mb-5">{t("把你的 SP 喜好装进瓶子：每项喜好一个瓶子，液面越高，喜好程度越高。")}</Text>
      <View className="flex-row mb-4">
        {(['templates', 'mine'] as const).map((value) => (
          <TouchableOpacity key={value} onPress={() => setTab(value)} accessibilityRole="tab"
            accessibilityState={{ selected: tab === value }}
            className={`flex-1 py-3 rounded-xl mx-1 ${tab === value ? 'bg-purple-600' : 'bg-card border border-border'}`}>
            <Text className={`text-center font-bold ${tab === value ? 'text-white' : 'text-foreground'}`}>
              {value === "templates" ? t("选择模板") : t("我的喜好")}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/bottles/template-editor')} className="bg-card border border-border p-4 rounded-xl mb-4">
        <Text className="text-purple-400 text-center font-semibold">{t("创建自定义模板")}</Text>
      </TouchableOpacity>

      {tab === 'templates' && (
        <View className="mb-4">
          <View className="flex-row items-center bg-card border border-border rounded-xl px-3 mb-3">
            <LucideIcons.Search size={16} color="#a1a1aa" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t("Bottle.searchPlaceholder")}
              placeholderTextColor="#71717a"
              className="flex-1 text-foreground py-2.5 px-2.5 text-sm"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} className="p-1">
                <LucideIcons.X size={16} color="#a1a1aa" />
              </TouchableOpacity>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {(['all', 'official', 'popular', 'created'] as const).map((key) => {
              const labelKey = key === 'all' ? 'Bottle.filterAll'
                : key === 'official' ? 'Bottle.filterOfficial'
                : key === 'popular' ? 'Bottle.filterPopular'
                : 'Bottle.filterMine';
              return (
                <TouchableOpacity
                  key={key}
                  onPress={() => setSubTab(key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: subTab === key }}
                  className={`px-3.5 py-1.5 rounded-full border ${subTab === key ? 'bg-purple-600 border-purple-500' : 'bg-card border-border'}`}
                >
                  <Text className={`text-xs font-semibold ${subTab === key ? 'text-white' : 'text-muted-foreground'}`}>{t(labelKey)}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {loading ? <ActivityIndicator size="large" color="#9370DB" /> : error ? (
        <View className="items-center py-8">
          <Text className="text-muted-foreground mb-4">{t(error)}</Text>
          <TouchableOpacity onPress={() => setReload((value) => value + 1)} className="p-3">
            <Text className="text-purple-400">{t("重新加载")}</Text>
          </TouchableOpacity>
        </View>
      ) : tab === 'templates' ? (
        filteredTemplates.length ? filteredTemplates.map((template) => {
          const localize = shouldLocalizeBottleTemplate(template);
          const alreadyFilled = saved.some((bottle) => bottle.template_id === template.id);
          return (
            <View key={template.id} className="bg-card border border-border rounded-2xl p-5 mb-4">
              <View className="flex-row items-center justify-between mb-2">
                <View className={`px-2.5 py-0.5 rounded-full ${!template.creator_id ? 'bg-purple-600/20 border border-purple-500/40' : 'bg-muted'}`}>
                  <Text className={`text-[11px] font-medium ${!template.creator_id ? 'text-purple-300' : 'text-muted-foreground'}`}>
                    {!template.creator_id ? t('Bottle.officialBadge') : `@${template.creator?.username || t('Mobile.p3')}`}
                  </Text>
                </View>
                <View className="flex-row items-center">
                  <LucideIcons.Users size={12} color="#a1a1aa" />
                  <Text className="text-muted-foreground text-xs ml-1">{t('Bottle.usageCount', { count: template.usage_count ?? 0 })}</Text>
                </View>
              </View>
              <TouchableOpacity accessibilityRole="button" onPress={() => router.push(`/bottles/${template.id}`)}>
                <Text className="text-foreground text-lg font-bold mb-1.5">{localize ? bottleText(t, template.title) : template.title}</Text>
                {!!template.description && <Text className="text-muted-foreground text-sm mb-3">{localize ? bottleText(t, template.description) : template.description}</Text>}
              </TouchableOpacity>
              <View className="flex-row flex-wrap items-center gap-2 pt-2 border-t border-border/60">
                <TouchableOpacity onPress={() => router.push(`/bottles/${template.id}`)} className="bg-purple-600/20 border border-purple-500/30 px-3 py-1.5 rounded-full">
                  <Text className="text-purple-300 text-xs font-bold">{alreadyFilled ? t("编辑我的喜好 →") : t("填写喜好瓶子 →")}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => router.push(`/bottles/template/${template.id}`)} className="bg-muted px-3 py-1.5 rounded-full flex-row items-center">
                  <LucideIcons.Sparkles size={12} color="#e4e4e7" />
                  <Text className="text-foreground text-xs ml-1">{t("Bottle.respondentsTab")}</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => router.push({ pathname: '/bottles/template-editor', params: { fork: template.id } })} className="bg-muted px-3 py-1.5 rounded-full flex-row items-center">
                  <LucideIcons.GitFork size={12} color="#e4e4e7" />
                  <Text className="text-foreground text-xs ml-1">{t("Bottle.forkTemplate")}</Text>
                </TouchableOpacity>
                {template.creator_id === userId && (
                  <TouchableOpacity onPress={() => router.push({ pathname: '/bottles/template-editor', params: { id: template.id } })} className="px-2 py-1.5">
                    <Text className="text-purple-400 text-xs">{t("管理模板")}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        }) : <Text className="text-muted-foreground text-center py-10">{t("暂无喜好模板。")}</Text>
      ) : (
        saved.length ? saved.map((bottle) => {
          const template = templates.find((item) => item.id === bottle.template_id);
          if (!template) return null;
          const sharedPostId = sharedPosts.get(bottle.id);
          const localize = shouldLocalizeBottleTemplate(template);
          const title = localize ? bottleText(t, template.title) : template.title;
          return <View key={bottle.id} className="bg-card border border-border rounded-2xl p-4 mb-4">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-foreground text-xl font-bold flex-1 mr-2">{title}</Text>
              <TouchableOpacity
                onPress={() => void handleTogglePin(bottle)}
                disabled={pinningId === bottle.id}
                accessibilityRole="button"
                className={`flex-row items-center px-3 py-1 rounded-full ${bottle.is_pinned ? 'bg-purple-600/25 border border-purple-500/40' : 'bg-muted'}`}
              >
                <LucideIcons.Pin size={12} color={bottle.is_pinned ? '#c084fc' : '#a1a1aa'} />
                <Text className={`text-xs ml-1 font-medium ${bottle.is_pinned ? 'text-purple-300' : 'text-muted-foreground'}`}>
                  {bottle.is_pinned ? t("Bottle.pinned") : t("Bottle.pin")}
                </Text>
              </TouchableOpacity>
            </View>
            <BottlePoster title={title} templateId={template.id} localizeLabels={localize} sections={bottleSections(template.schema)} answers={bottleAnswers(bottle.answers, template.schema)} color={bottle.color_hex || '#9370DB'} regionTag={regionTag} />
            {!!sharedPostId && (
              <Text className="text-muted-foreground text-xs text-center mt-2">{t("Bottle.liveSyncHint")}</Text>
            )}
            <View className="flex-row flex-wrap justify-center mt-1">
              <TouchableOpacity onPress={() => router.push(`/bottles/${template.id}`)} accessibilityRole="button" className="py-3 px-4">
                <Text className="text-purple-400 font-bold">{t("编辑喜好")}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => router.push(`/bottles/template/${template.id}`)} accessibilityRole="button" className="py-3 px-4">
                <Text className="text-foreground font-bold">{t("Bottle.respondentsTab")}</Text>
              </TouchableOpacity>
              {sharedPostId ? (
                <TouchableOpacity onPress={() => router.push(`/post/${sharedPostId}`)} accessibilityRole="button" className="py-3 px-4">
                  <Text className="text-rose-400 font-bold">{t("Bottle.viewSharedPost")}</Text>
                </TouchableOpacity>
              ) : (
                <TouchableOpacity onPress={() => setShareTarget({ id: bottle.id, title })} accessibilityRole="button" className="py-3 px-4">
                  <Text className="text-rose-400 font-bold">{t("分享到主页")}</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>;
        }) : <View className="items-center py-10">
          <Text className="text-muted-foreground mb-4">{t("你还没有填写喜好瓶子。")}</Text>
          <TouchableOpacity onPress={() => setTab('templates')} className="p-3">
            <Text className="text-purple-400">{t("选择模板，开始填写")}</Text>
          </TouchableOpacity>
        </View>
      )}
      <ShareBottleModal
        visible={!!shareTarget}
        userId={userId}
        bottleId={shareTarget?.id ?? null}
        bottleTitle={shareTarget?.title ?? ''}
        onClose={() => setShareTarget(null)}
        onShared={(postId) => {
          const id = shareTarget?.id;
          setShareTarget(null);
          if (id) {
            setSharedPosts(prev => {
              const next = new Map(prev);
              next.set(id, postId);
              return next;
            });
          }
          Alert.alert(t("已分享"), t("喜好瓶子已分享到主页动态。"));
        }}
      />
    </ScrollView>
  );
}
