import { useLanguage } from '../../../components/Language';
import { View, Text, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useEffect, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { Database } from '@otkr/types';
import { getBottleTemplate, saveUserBottle, getSavedBottle, getBottleShareStatus } from '@otkr/api';
import { supabase } from '../../../utils/supabase';
import { invalidateQueries } from '../../../utils/query-cache';
import PreferenceBottleGrid from '../../../components/PreferenceBottleGrid';
import ShareBottleModal from '../../../components/ShareBottleModal';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { bottleAnswers, bottleSections, bottleText, shouldLocalizeBottleTemplate } from '../../../utils/preference-bottles';

type Template = Database['public']['Tables']['bottle_templates']['Row'];
const COLORS = ['#9370DB', '#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#ec4899'];

export default function FillBottleScreen() {
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [template, setTemplate] = useState<Template | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [color, setColor] = useState('#9370DB');
  const [savedBottleId, setSavedBottleId] = useState<string | null>(null);
  const [sharedPostId, setSharedPostId] = useState<string | null>(null);
  const [shareModalVisible, setShareModalVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      setTemplate(null);
      try {
        if (!userId) throw new Error("Mobile.p32");
        const [data, savedData] = await Promise.all([
          getBottleTemplate(supabase, id),
          getSavedBottle(supabase, userId, id),
        ]);
        if (!active) return;
        const sections = bottleSections(data.schema);
        if (!sections.some((section) => section.labels.length)) throw new Error("Parity.bottleUnsupported");
        const initialAnswers = Object.fromEntries(sections.flatMap((section) => section.labels.map((label) => [label, 0])));
        setTemplate(data);
        setSavedBottleId(savedData?.id ?? null);
        setAnswers({ ...initialAnswers, ...bottleAnswers(savedData?.answers, data.schema) });
        setColor(savedData?.color_hex || '#9370DB');
        if (savedData?.id) {
          const shareMap = await getBottleShareStatus(supabase, [savedData.id]);
          if (active) setSharedPostId(shareMap.get(savedData.id) ?? null);
        } else {
          setSharedPostId(null);
        }
      } catch {
        if (active) setError('Mobile.p30');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [id, reload, userId]);

  const executeSave = async () => {
    if (!template || saving) return;
    setSaving(true);
    try {
      if (!userId) {
        Alert.alert(t("请先登录"), t("登录后才能保存喜好瓶子。"));
        return;
      }
      const savedBottle = await saveUserBottle(supabase, userId, id, answers, color);
      invalidateQueries('bottle-template:');
      invalidateQueries('bottle-template-respondents:');
      invalidateQueries('preference-bottles:');
      invalidateQueries('profile:');
      invalidateQueries('feed:');
      invalidateQueries('post:');
      invalidateQueries('discover-viewer:');
      setSavedBottleId(savedBottle.id);
      const shareMap = await getBottleShareStatus(supabase, [savedBottle.id]);
      const existingPostId = shareMap.get(savedBottle.id) ?? null;
      setSharedPostId(existingPostId);

      if (existingPostId) {
        Alert.alert(t("Mobile.savedTitle"), t("Bottle.liveSyncHint"), [
          { text: t("完成"), onPress: () => router.back() },
          { text: t("Bottle.viewSharedPost"), onPress: () => router.push(`/post/${existingPostId}`) },
        ]);
      } else {
        Alert.alert(t("Mobile.savedTitle"), t("你的 SP 喜好瓶子已更新，可在“我的喜好”和个人主页查看。"), [
          { text: t("完成"), onPress: () => router.back() },
          { text: t("分享到主页"), onPress: () => setShareModalVisible(true) },
        ]);
      }
    } catch {
      Alert.alert(t("保存失败"), t("喜好尚未保存，请重试。"));
    } finally {
      setSaving(false);
    }
  };

  const handleSave = () => {
    if (!template || saving) return;
    const allZero = Object.values(answers).every(level => level === 0);
    if (allZero) {
      Alert.alert(t("Bottle.confirmAllZeroTitle"), t("Bottle.confirmAllZeroBody"), [
        { text: t("Cancel"), style: 'cancel' },
        { text: t("保存"), onPress: () => void executeSave() },
      ]);
      return;
    }
    void executeSave();
  };

  const localize = template ? shouldLocalizeBottleTemplate(template) : false;
  const resolvedTitle = template ? (localize ? bottleText(t, template.title) : template.title) : '';

  return <View className="flex-1 bg-background">
    <Stack.Screen options={{ headerRight: () => (<TouchableOpacity onPress={handleSave} disabled={saving || loading || !template} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' }}>{saving ? <ActivityIndicator color="#9370DB" /> : <Text className="text-purple-400 font-bold">{t("保存")}</Text>}</TouchableOpacity>) }} />
    {loading ? <ActivityIndicator size="large" color="#9370DB" style={{ marginTop: 40 }} /> : error ? (
      <View className="items-center p-8">
        <Text className="text-muted-foreground mb-4">{t(error)}</Text>
        <TouchableOpacity onPress={() => setReload((value) => value + 1)} className="p-3"><Text className="text-purple-400">{t("重新加载")}</Text></TouchableOpacity>
      </View>
    ) : template && <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 40 }}>
      <Text className="text-foreground text-2xl font-bold text-center mb-2">{resolvedTitle}</Text>
      {!!template.description && <Text className="text-muted-foreground text-center mb-4">{localize ? bottleText(t, template.description) : template.description}</Text>}
      <Text className="text-muted-foreground text-center mb-1">{t("点击瓶子调整喜好程度，或用 ＋ / − 微调。0% 为不喜欢，100% 为非常喜欢。")}</Text>
      <Text className="text-muted-foreground text-xs text-center mb-2">{t("Bottle.dragHint")}</Text>
      <Text className="text-purple-300/90 text-xs text-center mb-6">{t("Bottle.scaleLegend")}</Text>
      <Text className="text-foreground text-center mb-3">{t("瓶子颜色")}</Text>
      <View className="flex-row flex-wrap justify-center mb-8">
        {COLORS.map((value) => <TouchableOpacity key={value} disabled={saving} onPress={() => setColor(value)}
          accessibilityRole="button" accessibilityLabel={`${t('Bottle.select_color')} ${value}`} accessibilityState={{ selected: color === value }}
          style={{ backgroundColor: value, margin: 4 }}
          className={`w-10 h-10 rounded-full ${color === value ? 'border-4 border-white' : ''}`} />)}
      </View>
      <PreferenceBottleGrid sections={bottleSections(template.schema)} answers={answers} color={color} localizeLabels={localize}
        onChange={saving ? undefined : (label, level) => setAnswers((previous) => ({ ...previous, [label]: level }))} />
      <TouchableOpacity onPress={handleSave} disabled={saving} accessibilityRole="button" className="bg-purple-600 rounded-xl py-4 items-center">
        <Text className="text-white font-bold">{saving ? t("保存中…") : t("保存我的喜好")}</Text>
      </TouchableOpacity>
      {!!sharedPostId && (
        <TouchableOpacity onPress={() => router.push(`/post/${sharedPostId}`)} accessibilityRole="button" className="mt-3 py-3 items-center">
          <Text className="text-rose-400 font-bold">{t("Bottle.viewSharedPost")}</Text>
        </TouchableOpacity>
      )}
    </ScrollView>}
    <ShareBottleModal
      visible={shareModalVisible}
      userId={userId}
      bottleId={savedBottleId}
      bottleTitle={resolvedTitle}
      onClose={() => { setShareModalVisible(false); router.back(); }}
      onShared={(postId) => {
        setShareModalVisible(false);
        setSharedPostId(postId);
        invalidateQueries('feed:');
        invalidateQueries('profile:');
        invalidateQueries('post:');
        Alert.alert(t("已分享"), t("喜好瓶子已分享到主页动态。"));
        router.back();
      }}
    />
  </View>;
}
