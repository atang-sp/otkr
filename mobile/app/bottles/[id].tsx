import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { Database } from '@otkr/types';
import { getBottleTemplate, saveUserBottle } from '@otkr/api';
import { supabase } from '../../utils/supabase';
import PreferenceBottleGrid from '../../components/PreferenceBottleGrid';
import { bottleAnswers, bottleSections } from '../../utils/preference-bottles';

type Template = Database['public']['Tables']['bottle_templates']['Row'];
const COLORS = ['#9370DB', '#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#ec4899'];

export default function FillBottleScreen() {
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
        if (!auth.user) throw new Error('请先登录。');
        const [data, savedResult] = await Promise.all([
          getBottleTemplate(supabase, id),
          supabase.from('user_bottles').select('*').eq('user_id', auth.user.id).eq('template_id', id).maybeSingle(),
        ]);
        if (savedResult.error) throw savedResult.error;
        if (!active) return;
        const sections = bottleSections(data.schema);
        if (!sections.some((section) => section.labels.length)) throw new Error('模板暂不支持喜好瓶子。');
        const initialAnswers = Object.fromEntries(sections.flatMap((section) => section.labels.map((label) => [label, 0])));
        setTemplate(data);
        setAnswers({ ...initialAnswers, ...bottleAnswers(savedResult.data?.answers) });
        setColor(savedResult.data?.color_hex || '#9370DB');
      } catch {
        if (active) setError('喜好模板加载失败，请重试。');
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
        Alert.alert('请先登录', '登录后才能保存喜好瓶子。');
        return;
      }
      await saveUserBottle(supabase, auth.user.id, id, answers, color);
      Alert.alert('已保存', '你的 SP 喜好瓶子已更新，可在“我的喜好”和个人主页查看。', [
        { text: '完成', onPress: () => router.back() },
      ]);
    } catch {
      Alert.alert('保存失败', '喜好尚未保存，请重试。');
    } finally {
      setSaving(false);
    }
  };

  return <View className="flex-1 bg-background">
    <View className="flex-row items-center justify-between p-4 border-b border-border pt-12">
      <TouchableOpacity onPress={() => router.back()} accessibilityRole="button" className="py-2 pr-4">
        <Text className="text-purple-400">返回</Text>
      </TouchableOpacity>
      <Text className="text-foreground text-lg font-bold flex-1 text-center" numberOfLines={1}>SP 喜好瓶子</Text>
      <TouchableOpacity onPress={handleSave} disabled={saving || loading || !template} accessibilityRole="button" className="py-2 pl-4">
        {saving ? <ActivityIndicator color="#9370DB" /> : <Text className="text-purple-400 font-bold">保存</Text>}
      </TouchableOpacity>
    </View>
    {loading ? <ActivityIndicator size="large" color="#9370DB" style={{ marginTop: 40 }} /> : error ? (
      <View className="items-center p-8">
        <Text className="text-muted-foreground mb-4">{error}</Text>
        <TouchableOpacity onPress={() => setReload((value) => value + 1)} className="p-3"><Text className="text-purple-400">重新加载</Text></TouchableOpacity>
      </View>
    ) : template && <ScrollView className="flex-1 p-4" contentContainerStyle={{ paddingBottom: 40 }}>
      <Text className="text-foreground text-2xl font-bold text-center mb-2">{template.title}</Text>
      {!!template.description && <Text className="text-muted-foreground text-center mb-4">{template.description}</Text>}
      <Text className="text-muted-foreground text-center mb-6">点击瓶子调整喜好程度，或用 ＋ / − 微调。0% 为不喜欢，100% 为非常喜欢。</Text>
      <Text className="text-foreground text-center mb-3">瓶子颜色</Text>
      <View className="flex-row flex-wrap justify-center mb-8">
        {COLORS.map((value) => <TouchableOpacity key={value} disabled={saving} onPress={() => setColor(value)}
          accessibilityRole="button" accessibilityLabel={`选择颜色 ${value}`} accessibilityState={{ selected: color === value }}
          style={{ backgroundColor: value, margin: 4 }}
          className={`w-10 h-10 rounded-full ${color === value ? 'border-4 border-white' : ''}`} />)}
      </View>
      <PreferenceBottleGrid sections={bottleSections(template.schema)} answers={answers} color={color}
        onChange={saving ? undefined : (label, level) => setAnswers((previous) => ({ ...previous, [label]: level }))} />
      <TouchableOpacity onPress={handleSave} disabled={saving} accessibilityRole="button" className="bg-purple-600 rounded-xl py-4 items-center">
        <Text className="text-white font-bold">{saving ? '保存中…' : '保存我的喜好'}</Text>
      </TouchableOpacity>
    </ScrollView>}
  </View>;
}
