import { useLanguage } from '../../../components/Language';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useEffect, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import type { Database } from '@otkr/types';
import { getBottleTemplate, saveUserBottle } from '@otkr/api';
import { supabase } from '../../../utils/supabase';
import PreferenceBottleGrid from '../../../components/PreferenceBottleGrid';
import { bottleAnswers, bottleSections } from '../../../utils/preference-bottles';

type Template = Database['public']['Tables']['bottle_templates']['Row'];
const COLORS = ['#9370DB', '#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#ec4899'];

export default function FillBottleScreen() {
  const { t } = useLanguage();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [template, setTemplate] = useState<Template | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [color, setColor] = useState('#9370DB');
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
        const [data, savedResult] = await Promise.all([
          getBottleTemplate(supabase, id),
          supabase.from('user_bottles').select('*').eq('user_id', auth.user.id).eq('template_id', id).maybeSingle(),
        ]);
        if (savedResult.error) throw savedResult.error;
        if (!active) return;
        const sections = bottleSections(data.schema);
        if (!sections.some((section) => section.labels.length)) throw new Error("Parity.bottleUnsupported");
        const initialAnswers = Object.fromEntries(sections.flatMap((section) => section.labels.map((label) => [label, 0])));
        setTemplate(data);
        setAnswers({ ...initialAnswers, ...bottleAnswers(savedResult.data?.answers, data.schema) });
        setColor(savedResult.data?.color_hex || '#9370DB');
      } catch {
        if (active) setError('Mobile.p30');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [id, reload]);

  const handleSave = async () => {
    if (!template || saving) return;
    setSaving(true);
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) {
        Alert.alert(t("请先登录"), t("登录后才能保存喜好瓶子。"));
        return;
      }
      await saveUserBottle(supabase, auth.user.id, id, answers, color);
      Alert.alert(t("已保存"), t("你的 SP 喜好瓶子已更新，可在“我的喜好”和个人主页查看。"), [
        { text: t("完成"), onPress: () => router.back() },
      ]);
    } catch {
      Alert.alert(t("保存失败"), t("喜好尚未保存，请重试。"));
    } finally {
      setSaving(false);
    }
  };

  return <View className="flex-1 bg-background">
    <Stack.Screen options={{ headerRight: () => (<TouchableOpacity onPress={handleSave} disabled={saving || loading || !template} accessibilityRole="button" style={{ minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' }}>{saving ? <ActivityIndicator color="#9370DB" /> : <Text className="text-purple-400 font-bold">{t("保存")}</Text>}</TouchableOpacity>) }} />
    {loading ? <ActivityIndicator size="large" color="#9370DB" style={{ marginTop: 40 }} /> : error ? (
      <View className="items-center p-8">
        <Text className="text-muted-foreground mb-4">{t(error)}</Text>
        <TouchableOpacity onPress={() => setReload((value) => value + 1)} className="p-3"><Text className="text-purple-400">{t("重新加载")}</Text></TouchableOpacity>
      </View>
    ) : template && <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 40 }}>
      <Text className="text-foreground text-2xl font-bold text-center mb-2">{template.creator_id ? template.title : t(template.title)}</Text>
      {!!template.description && <Text className="text-muted-foreground text-center mb-4">{template.creator_id ? template.description : t(template.description)}</Text>}
      <Text className="text-muted-foreground text-center mb-6">{t("点击瓶子调整喜好程度，或用 ＋ / − 微调。0% 为不喜欢，100% 为非常喜欢。")}</Text>
      <Text className="text-foreground text-center mb-3">{t("瓶子颜色")}</Text>
      <View className="flex-row flex-wrap justify-center mb-8">
        {COLORS.map((value) => <TouchableOpacity key={value} disabled={saving} onPress={() => setColor(value)}
          accessibilityRole="button" accessibilityLabel={`选择颜色 ${value}`} accessibilityState={{ selected: color === value }}
          style={{ backgroundColor: value, margin: 4 }}
          className={`w-10 h-10 rounded-full ${color === value ? 'border-4 border-white' : ''}`} />)}
      </View>
      <PreferenceBottleGrid sections={bottleSections(template.schema)} answers={answers} color={color} localizeLabels={!template.creator_id || template.title === 'SP纯小圈基础属性档案'}
        onChange={saving ? undefined : (label, level) => setAnswers((previous) => ({ ...previous, [label]: level }))} />
      <TouchableOpacity onPress={handleSave} disabled={saving} accessibilityRole="button" className="bg-purple-600 rounded-xl py-4 items-center">
        <Text className="text-white font-bold">{saving ? t("保存中…") : t("保存我的喜好")}</Text>
      </TouchableOpacity>
    </ScrollView>}
  </View>;
}
