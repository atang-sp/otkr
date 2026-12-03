import { useLanguage } from '../../../components/Language';
import { useEffect, useState } from 'react';
import { Alert, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { getBottleTemplate, saveBottleTemplate, archiveBottleTemplate, bottleSections } from '@otkr/api';
import { bottleText, shouldLocalizeBottleTemplate } from '../../../utils/preference-bottles';
import { supabase } from '../../../utils/supabase';
import * as Crypto from 'expo-crypto';

type Section = { id: string; name: string; labels: string };
export default function TemplateEditor() {
  const { id, fork } = useLocalSearchParams<{ id?: string; fork?: string }>();
  const editId = typeof id === 'string' && id ? id : undefined;
  const forkId = !editId && typeof fork === 'string' && fork ? fork : undefined;
  return <TemplateForm key={editId || (forkId ? `fork-${forkId}` : 'new')} id={editId} forkId={forkId} />;
}
function TemplateForm({ id, forkId }: { id?: string; forkId?: string }) {
  const { t, errorText } = useLanguage();
  const router = useRouter();
  const sourceId = id ?? forkId;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setPublic] = useState(true);
  const [sections, setSections] = useState<Section[]>([]);
  const [used, setUsed] = useState(false);
  const [busy, setBusy] = useState(!!sourceId);
  const [loaded, setLoaded] = useState(!sourceId);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    if (sourceId) void getBottleTemplate(supabase, sourceId).then(template => {
      if (!active) return;
      const localize = !!forkId && shouldLocalizeBottleTemplate(template);
      const baseTitle = localize ? bottleText(t, template.title) : template.title;
      const baseDesc = template.description ? (localize ? bottleText(t, template.description) : template.description) : '';
      setTitle(forkId ? `${baseTitle} (${t('Bottle.forkSuffix')})` : template.title);
      setDescription(baseDesc);
      setPublic(forkId ? true : template.is_public);
      setUsed(!forkId && template.usage_count > 0);
      setSections(bottleSections(template.schema).map((section, index) => ({
        id: `section-${index}`,
        name: localize ? bottleText(t, section.section_name) : section.section_name,
        labels: section.labels.map(label => localize ? bottleText(t, label) : label).join(', '),
      })));
      setLoaded(true);
    }).catch(() => { if (active) setError('Mobile.p30'); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [sourceId, forkId, attempt, t]);
  const change = (index: number, update: Partial<Section>) => setSections(previous => previous.map((section, at) => at === index ? { ...section, ...update } : section));
  const save = async () => {
    if (busy || !loaded) return;
    setBusy(true);
    try {
      const schema = sections.map(section => ({ id: section.id, section_name: section.name, labels: section.labels.split(/[,，]/).map(value => value.trim()).filter(Boolean) }));
      // Preserve the original schema byte-for-byte when it has historical answers.
      const original = used && id ? await getBottleTemplate(supabase, id) : null;
      await saveBottleTemplate(supabase, { title, description, isPublic, schema: original?.schema ?? schema }, id);
      router.dismissTo('/bottles/templates');
    } catch (error) { Alert.alert(t("保存失败"), errorText(error)); }
    finally { setBusy(false); }
  };
  const remove = () => Alert.alert(t("删除模板"), t("模板将从发现列表移除，历史填写会保留。"), [{ text: t("取消"), style: 'cancel' }, { text: t("删除"), style: 'destructive', onPress: async () => {
    if (!id || busy) return;
    setBusy(true);
    try { await archiveBottleTemplate(supabase, id); router.dismissTo('/bottles/templates'); }
    catch (error) { Alert.alert(t("删除失败"), errorText(error)); }
    finally { setBusy(false); }
  } }]);
  return <ScrollView className="flex-1 bg-background p-4" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 64 }}>
    <Text className="text-foreground text-xl font-bold mb-4">{id ? t("编辑模板") : t("创建 SP 喜好模板")}</Text>
    {error && <TouchableOpacity accessibilityRole="button" onPress={() => { setError(''); setBusy(true); setAttempt(value => value + 1); }}><Text className="text-red-400 p-3">{t(error)} {t('Mobile.retry')}</Text></TouchableOpacity>}
    <Text className="text-muted-foreground">{t("模板标题")}</Text><TextInput testID="template-title" editable={!busy} value={title} onChangeText={setTitle} maxLength={100} className="text-foreground bg-card p-3 rounded-xl mb-4" />
    <Text className="text-muted-foreground">{t("Bottles.description")}</Text><TextInput editable={!busy} value={description} onChangeText={setDescription} maxLength={1000} multiline className="text-foreground bg-card p-3 rounded-xl mb-4" />
    <View className="flex-row items-center mb-4"><Text className="text-foreground flex-1">{t("公开模板")}</Text><Switch disabled={busy} value={isPublic} onValueChange={setPublic} /></View>
    {used && <Text className="text-muted-foreground mb-4">{t("已有历史填写，分类和喜好项目不可更改。可编辑标题、简介和公开状态。")}</Text>}
    {sections.map((section, index) => <View key={section.id} className="bg-card p-4 rounded-xl mb-4">
      <TextInput testID={`template-section-${index}`} editable={!busy && !used} value={section.name} onChangeText={name => change(index, { name })} placeholder={t("分类名称")} placeholderTextColor="#888" className="text-foreground p-2" />
      <TextInput testID={`template-labels-${index}`} editable={!busy && !used} value={section.labels} onChangeText={labels => change(index, { labels })} placeholder={t("喜好项目，以逗号分隔")} placeholderTextColor="#888" multiline className="text-foreground p-2" />
      {!used && <View className="flex-row"><TouchableOpacity disabled={busy || index === 0} onPress={() => setSections(previous => { const next = [...previous]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; return next; })} className="p-3"><Text className="text-purple-400">{t("上移")}</Text></TouchableOpacity><TouchableOpacity disabled={busy} onPress={() => setSections(previous => previous.filter((_, at) => at !== index))} className="p-3"><Text className="text-red-400">{t("删除分类")}</Text></TouchableOpacity></View>}
    </View>)}
    {!used && <TouchableOpacity disabled={busy} onPress={() => setSections(previous => [...previous, { id: Crypto.randomUUID(), name: '', labels: '' }])} className="p-4"><Text className="text-purple-400">{t("＋ 添加分类")}</Text></TouchableOpacity>}
    <TouchableOpacity disabled={busy || !loaded} onPress={() => void save()} className="bg-purple-600 p-4 rounded-xl items-center"><Text className="text-white">{busy ? t("处理中…") : t("保存模板")}</Text></TouchableOpacity>
    {id && <TouchableOpacity disabled={busy} onPress={remove} className="p-4 items-center"><Text className="text-red-400">{t("删除模板")}</Text></TouchableOpacity>}
  </ScrollView>;
}
