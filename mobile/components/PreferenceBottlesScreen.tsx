import { useLanguage } from './Language';
import { useCallback, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import type { Database } from '@otkr/types';
import { supabase } from '../utils/supabase';
import BottlePoster from './BottlePoster';
import { bottleAnswers, bottleSections } from '../utils/preference-bottles';

type Template = Database['public']['Tables']['bottle_templates']['Row'];
type SavedBottle = Database['public']['Tables']['user_bottles']['Row'];

export default function PreferenceBottlesScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [saved, setSaved] = useState<SavedBottle[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [tab, setTab] = useState<'templates' | 'mine'>('templates');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const { data: auth, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!auth.user) throw new Error("Mobile.p32");
        const [templateResult, savedResult] = await Promise.all([
          supabase.from('bottle_templates').select('*').order('created_at', { ascending: false }),
          supabase.from('user_bottles').select('*').eq('user_id', auth.user.id).order('updated_at', { ascending: false }),
        ]);
        if (templateResult.error) throw templateResult.error;
        if (savedResult.error) throw savedResult.error;
        if (active) {
          setUserId(auth.user.id);
          setTemplates(templateResult.data ?? []);
          setSaved(savedResult.data ?? []);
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

  return (
    <ScrollView className="flex-1 bg-background" contentContainerStyle={{ padding: 16, paddingBottom: 96 }}>
      <Text className="text-foreground text-3xl font-bold mb-2">{t("SP 喜好瓶子")}</Text>
      <Text className="text-muted-foreground mb-5">{t("把你的 SP 喜好装进瓶子：每项喜好一个瓶子，液面越高，喜好程度越高。")}</Text>
      <View className="flex-row mb-6">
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
      <TouchableOpacity accessibilityRole="button" onPress={() => router.push('/bottles/template-editor')} className="bg-card p-4 rounded-xl mb-4"><Text className="text-purple-400 text-center">{t("创建自定义模板")}</Text></TouchableOpacity>
      {loading ? <ActivityIndicator size="large" color="#9370DB" /> : error ? (
        <View className="items-center py-8">
          <Text className="text-muted-foreground mb-4">{t(error)}</Text>
          <TouchableOpacity onPress={() => setReload((value) => value + 1)} className="p-3">
            <Text className="text-purple-400">{t("重新加载")}</Text>
          </TouchableOpacity>
        </View>
      ) : tab === 'templates' ? (
        templates.filter(template => !template.archived_at).length ? templates.filter(template => !template.archived_at).map((template) => (
          <TouchableOpacity key={template.id} accessibilityRole="button"
            onPress={() => router.push(`/bottles/${template.id}`)}
            className="bg-card border border-border rounded-2xl p-5 mb-4">
            <Text className="text-foreground text-lg font-bold mb-2">{template.creator_id ? template.title : t(template.title)}</Text>
            {!!template.description && <Text className="text-muted-foreground mb-4">{template.creator_id ? template.description : t(template.description)}</Text>}
            {template.creator_id === userId && <TouchableOpacity onPress={event => { event.stopPropagation(); router.push({ pathname: '/bottles/template-editor', params: { id: template.id } }); }} className="py-3"><Text className="text-purple-400">{t("管理模板")}</Text></TouchableOpacity>}
            <Text className="text-purple-400 font-bold">{saved.some((bottle) => bottle.template_id === template.id) ? t("编辑我的喜好 →") : t("填写喜好瓶子 →")}</Text>
          </TouchableOpacity>
        )) : <Text className="text-muted-foreground text-center py-10">{t("暂无喜好模板。")}</Text>
      ) : (
        saved.length ? saved.map((bottle) => {
          const template = templates.find((item) => item.id === bottle.template_id);
          if (!template) return null;
          return <View key={bottle.id} className="bg-card border border-border rounded-2xl p-4 mb-4">
            <Text className="text-foreground text-xl font-bold mb-4">{template.creator_id ? template.title : t(template.title)}</Text>
            <BottlePoster title={template.creator_id ? template.title : t(template.title)} localizeLabels={!template.creator_id || template.title === 'SP纯小圈基础属性档案'} sections={bottleSections(template.schema)} answers={bottleAnswers(bottle.answers, template.schema)} color={bottle.color_hex || '#9370DB'} />
            <TouchableOpacity onPress={() => router.push(`/bottles/${template.id}`)} accessibilityRole="button" className="py-3">
              <Text className="text-purple-400 text-center font-bold">{t("编辑喜好")}</Text>
            </TouchableOpacity>
          </View>;
        }) : <View className="items-center py-10">
          <Text className="text-muted-foreground mb-4">{t("你还没有填写喜好瓶子。")}</Text>
          <TouchableOpacity onPress={() => setTab('templates')} className="p-3">
            <Text className="text-purple-400">{t("选择模板，开始填写")}</Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
}
