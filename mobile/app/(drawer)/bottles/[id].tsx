import { useLanguage } from '../../../components/Language';
import { View, Text, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useEffect, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { Database } from '@otkr/types';
import { getBottleTemplate, saveUserBottle, getSavedBottle, getBottleShareStatus } from '@otkr/api';
import { supabase } from '../../../utils/supabase';
import PreferenceBottleGrid from '../../../components/PreferenceBottleGrid';
import ShareBottleModal from '../../../components/ShareBottleModal';
import { bottleAnswers, bottleSections, bottleText, shouldLocalizeBottleTemplate } from '../../../utils/preference-bottles';

type Template = Database['public']['Tables']['bottle_templates']['Row'];
const COLORS = ['#9370DB', '#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#ec4899'];

export default function FillBottleScreen() {
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [template, setTemplate] = useState<Template | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [color, setColor] = useState('#9370DB');
  const [userId, setUserId] = useState<string | null>(null);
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
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth.user) throw new Error("Mobile.p32");
        const [data, savedData] = await Promise.all([
          getBottleTemplate(supabase, id),
          getSavedBottle(supabase, auth.user.id, id),
        ]);
        if (!active) return;
        const sections = bottleSections(data.schema);
        if (!sections.some((section) => section.labels.length)) throw new Error("Parity.bottleUnsupported");
        const initialAnswers = Object.fromEntries(sections.flatMap((section) => section.labels.map((label) => [label, 0])));
        setUserId(auth.user.id);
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
  }, [id, reload]);

  const executeSave = async () => {
    if (!template || saving) return;
    setSaving(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) {
        Alert.alert(t("\u8bf7\u5148\u767b\u5f55"), t("\u767b\u5f55\u540e\u624d\u80fd\u4fdd\u5b58\u559c\u597d\u74f6\u5b50\u3002"));
        return;
      }
      const savedBottle = await saveUserBottle(supabase, auth.user.id, id, answers, color);
      setUserId(auth.user.id);
      setSavedBottleId(savedBottle.id);
      const shareMap = await getBottleShareStatus(supabase, [savedBottle.id]);
      const existingPostId = shareMap.get(savedBottle.id) ?? null;
      setSharedPostId(existingPostId);

      if (existingPostId) {
        Alert.alert(t("\u5df2\u4fdd\u5b58"), t("Bottle.liveSyncHint"), [
          { text: t("\u5b8c\u6210"), onPress: () => router.back() },
          { text: t("Bottle.viewSharedPost"), onPress: () => router.push(`/post/${existingPostId}`) },
        ]);
      } else {
        Alert.alert(t("\u5df2\u4fdd\u5b58"), t("\u4f60\u7684 SP \u559c\u597d\u74f6\u5b50\u5df2\u66f4\u65b0\uff0c\u53ef\u5728\u201c\u6211\u7684\u559c\u597d\u201d\u548c\u4e2a\u4eba\u4e3b\u9875\u67e5\u770b\u3002"), [
          { text: t("\u5b8c\u6210"), onPress: () => router.back() },
          { text: t("\u5206\u4eab\u5230\u4e3b\u9875"), onPress: () => setShareModalVisible(true) },
        ]);
      }
    } catch {
      Alert.alert(t("\u4fdd\u5b58\u5931\u8d25"), t("\u559c\u597d\u5c1a\u672a\u4fdd\u5b58\uff0c\u8bf7\u91cd\u8bd5\u3002"));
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
        { text: t("\u4fdd\u5b58"), onPress: () => void executeSave() },
      ]);
      return;
    }
    void executeSave();
  };

  const localize = template ? shouldLocalizeBottleTemplate(template) : false;
  const resolvedTitle = template ? (localize ? bottleText(t, template.title) : template.title) : '';

  return <View className="flex-1 bg-background">
    <Stack.Screen options={{ headerRight: () => (<TouchableOpacity onPress={handleSave} disabled={saving || loading || !template} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' }}>{saving ? <ActivityIndicator color="#9370DB" /> : <Text className="text-purple-400 font-bold">{t("\u4fdd\u5b58")}</Text>}</TouchableOpacity>) }} />
    {loading ? <ActivityIndicator size="large" color="#9370DB" style={{ marginTop: 40 }} /> : error ? (
      <View className="items-center p-8">
        <Text className="text-muted-foreground mb-4">{t(error)}</Text>
        <TouchableOpacity onPress={() => setReload((value) => value + 1)} className="p-3"><Text className="text-purple-400">{t("\u91cd\u65b0\u52a0\u8f7d")}</Text></TouchableOpacity>
      </View>
    ) : template && <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 40 }}>
      <Text className="text-foreground text-2xl font-bold text-center mb-2">{resolvedTitle}</Text>
      {!!template.description && <Text className="text-muted-foreground text-center mb-4">{localize ? bottleText(t, template.description) : template.description}</Text>}
      <Text className="text-muted-foreground text-center mb-1">{t("\u70b9\u51fb\u74f6\u5b50\u8c03\u6574\u559c\u597d\u7a0b\u5ea6\uff0c\u6216\u7528 \uff0b / \u2212 \u5fae\u8c03\u30020% \u4e3a\u4e0d\u559c\u6b22\uff0c100% \u4e3a\u975e\u5e38\u559c\u6b22\u3002")}</Text>
      <Text className="text-muted-foreground text-xs text-center mb-2">{t("Bottle.dragHint")}</Text>
      <Text className="text-purple-300/90 text-xs text-center mb-6">{t("Bottle.scaleLegend")}</Text>
      <Text className="text-foreground text-center mb-3">{t("\u74f6\u5b50\u989c\u8272")}</Text>
      <View className="flex-row flex-wrap justify-center mb-8">
        {COLORS.map((value) => <TouchableOpacity key={value} disabled={saving} onPress={() => setColor(value)}
          accessibilityRole="button" accessibilityLabel={`\u9009\u62e9\u989c\u8272 ${value}`} accessibilityState={{ selected: color === value }}
          style={{ backgroundColor: value, margin: 4 }}
          className={`w-10 h-10 rounded-full ${color === value ? 'border-4 border-white' : ''}`} />)}
      </View>
      <PreferenceBottleGrid sections={bottleSections(template.schema)} answers={answers} color={color} localizeLabels={localize}
        onChange={saving ? undefined : (label, level) => setAnswers((previous) => ({ ...previous, [label]: level }))} />
      <TouchableOpacity onPress={handleSave} disabled={saving} accessibilityRole="button" className="bg-purple-600 rounded-xl py-4 items-center">
        <Text className="text-white font-bold">{saving ? t("\u4fdd\u5b58\u4e2d\u2026") : t("\u4fdd\u5b58\u6211\u7684\u559c\u597d")}</Text>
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
        Alert.alert(t("\u5df2\u5206\u4eab"), t("\u559c\u597d\u74f6\u5b50\u5df2\u5206\u4eab\u5230\u4e3b\u9875\u52a8\u6001\u3002"));
        router.back();
      }}
    />
  </View>;
}
