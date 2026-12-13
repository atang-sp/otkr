import { useLanguage } from '../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, TextInput, KeyboardAvoidingView, Platform, Switch } from 'react-native';
import { useState } from 'react';
import { supabase } from '../../../utils/supabase';
import { useContentPreferences } from '../../../components/ContentPreferences';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import { Trash2 } from 'lucide-react-native';
import { getMutedTags, getUserSettings, muteTag, unmuteTag, saveUserSettings } from '@otkr/api';
import { useQuery } from '../../../hooks/useQuery';
import { invalidateQueries } from '../../../utils/query-cache';

export default function MutedTagsScreen() {
  const { t, errorText } = useLanguage();
  const { refresh } = useContentPreferences();
  const { session } = useAccountNavigation();
  const userId = session?.user.id;
  const [error, setError] = useState('');
  const [newTag, setNewTag] = useState('');
  const [action, setAction] = useState<'mute' | 'blur'>('mute');
  const [saving, setSaving] = useState(false);
  const headerHeight = useHeaderHeight();

  const preferencesKey = userId ? `muted-tags:${userId}` : null;
  const preferences = useQuery(preferencesKey, async () => {
    const [prefs, saved] = await Promise.all([
      getMutedTags(supabase, userId as string),
      getUserSettings(supabase, userId as string),
    ]);
    return { tags: prefs || [], settings: saved };
  }, { staleTime: 30_000 });

  const mutate = async (write: (account: string) => Promise<unknown>, clearDraft = false) => {
    if (saving || !userId || !preferencesKey) return;
    setSaving(true); setError('');
    try {
      await write(userId);
      invalidateQueries(preferencesKey);
      await preferences.refresh();
      if (!await refresh()) throw new Error('Loading failed. Please retry.');
      if (clearDraft) setNewTag('');
    } catch (cause) { setError(errorText(cause)); }
    finally { setSaving(false); }
  };

  if (preferences.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white" /></View>;
  if (preferences.error) return <View className="flex-1 bg-background justify-center items-center p-6">
    <Text testID="preferences-load-error" className="text-red-400">{t('Loading failed. Please retry.')}</Text>
    <TouchableOpacity accessibilityRole="button" onPress={() => void preferences.refresh()} className="p-4"><Text className="text-foreground">{t('Retry')}</Text></TouchableOpacity>
  </View>;

  return <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-background">
    {error && <Text testID="preferences-operation-error" accessibilityRole="alert" className="p-4 text-red-400">{error}</Text>}
    <View className="p-4 flex-row items-center justify-between">
      <Text className="text-foreground flex-1">{t('Show sensitive content by default')}</Text>
      <Switch accessibilityLabel={t('Show sensitive content by default')} value={preferences.data?.settings?.show_sensitive ?? false} disabled={saving || !preferences.data?.settings} onValueChange={value => void mutate(account => saveUserSettings(supabase, account, { show_sensitive: value }))} />
    </View>
    <View className="flex-row gap-3 px-4">{(['mute', 'blur'] as const).map(value => <TouchableOpacity key={value} disabled={saving} onPress={() => setAction(value)} accessibilityRole="radio" accessibilityState={{ selected: action === value }} className="p-3 bg-card rounded-lg"><Text className={action === value ? 'text-rose-400' : 'text-muted-foreground'}>{t(value === 'mute' ? 'Hide tag' : 'Blur tag')}</Text></TouchableOpacity>)}</View>
    <View className="p-4 flex-row border-b border-border">
      <TextInput testID="preference-tag-input" className="flex-1 bg-card text-foreground px-4 py-2 rounded-l-lg border border-border" placeholder={t('Enter a tag...')} placeholderTextColor="#6b7280" value={newTag} onChangeText={setNewTag} autoCapitalize="none" editable={!saving} />
      <TouchableOpacity accessibilityRole="button" disabled={saving || !newTag.trim()} className="bg-rose-500 px-4 justify-center items-center rounded-r-lg" onPress={() => void mutate(account => muteTag(supabase, account, newTag.trim(), action), true)}><Text className="text-foreground font-bold">{t('Add')}</Text></TouchableOpacity>
    </View>
    <FlatList data={preferences.data?.tags ?? []} extraData={saving} keyExtractor={item => item.tag} renderItem={({ item }) => (
      <View className="flex-row items-center p-4 border-b border-border">
        <Text className="text-foreground text-lg flex-1">#{item.tag}</Text>
        <TouchableOpacity accessibilityRole="button" disabled={saving} accessibilityLabel={t('Settings.tagMuting') + ': ' + item.tag} className="bg-muted p-3 rounded mr-3" onPress={() => void mutate(account => muteTag(supabase, account, item.tag, item.action === 'mute' ? 'blur' : 'mute'))}><Text className="text-muted-foreground text-xs uppercase">{t(item.action === 'mute' ? 'Mobile.p9' : 'Mobile.p10')}</Text></TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" disabled={saving} accessibilityLabel={t('Delete') + ': ' + item.tag} onPress={() => void mutate(account => unmuteTag(supabase, account, item.tag))}><Trash2 size={20} color="#ef4444" /></TouchableOpacity>
      </View>
    )} ListEmptyComponent={<View className="py-20 items-center"><Text className="text-muted-foreground">{t('No muted tags.')}</Text></View>} />
  </KeyboardAvoidingView>;
}
