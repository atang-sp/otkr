import { useLanguage } from '../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, Alert, ScrollView, Image } from 'react-native';
import { useState, useEffect, useRef } from 'react';
import { supabase } from '../../../utils/supabase';
import { Stack, useRouter } from 'expo-router';
import { getProfile, validateProfileInput } from '@otkr/api';
import * as ImagePicker from 'expo-image-picker';
import { serverOperation } from '../../../utils/server';
import { appendPickedImage } from '../../../utils/image-upload';
import { localizePronouns, localizeRole } from '../../../utils/profile-labels';
import { invalidateQueries } from '../../../utils/query-cache';
import { useAccountNavigation } from '../../../components/AccountNavigation';

const fields = [
  ['username', 'Username', 30], ['bio', 'Bio', 160], ['role', 'Role', 50],
  ['pronouns', 'Pronouns', 50], ['location_region', 'Region', 100], ['kinks', 'Kinks (comma separated)', 1500],
] as const;

const FIELD_PRESETS: Partial<Record<(typeof fields)[number][0], readonly string[]>> = {
  role: ['Dom', 'Sub', 'Switch', 'Top', 'Bottom', 'Brat', 'Side'],
  pronouns: ['She/Her', 'He/Him', 'They/Them'],
  location_region: ['上海', '北京', '广州', '深圳', '成都', '杭州', '南京', '香港', 'Tokyo', 'Singapore'],
};
export default function EditProfileScreen() {
  const { t, errorText } = useLanguage();
  const { session, refreshProfile } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [form, setForm] = useState({ username: '', bio: '', role: '', pronouns: '', location_region: '', kinks: '' });
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatar, setAvatar] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [profileReady, setProfileReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef(false);
  const headerHeight = useHeaderHeight();
  const router = useRouter();

  useEffect(() => {
    let active = true;
    async function load() {
      if (!userId) throw new Error('Please sign in again.');
      const profile = await getProfile(supabase, userId);
      if (!active) return;
      setForm({ username: profile.username, bio: profile.bio || '', role: profile.role || '', pronouns: profile.pronouns || '', location_region: profile.location_region || '', kinks: profile.kinks?.join(', ') || '' });
      setAvatarUrl(profile.avatar_url);
      setProfileReady(true);
    }
    void load().catch(() => { if (active) setError('Mobile.p30'); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt, userId]);
  const pickAvatar = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
      if (!result.canceled) setAvatar(result.assets[0]);
    } catch { Alert.alert(t("Error"), t("Could not open your photo library.")); }
  };
  const handleSave = async () => {
    if (inFlight.current || !profileReady) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      if (!userId) throw new Error('Please sign in again.');
      const input = validateProfileInput(form);
      const body = new FormData();
      for (const [key, value] of Object.entries(input)) body.append(key, Array.isArray(value) ? value.join(',') : value || '');
      if (avatar) await appendPickedImage(body, 'avatar', avatar);
      await serverOperation<{ username: string }>('/api/profile', { body });
      invalidateQueries('my-profile:');
      invalidateQueries('profile:');
      invalidateQueries('feed:');
      invalidateQueries('tag:');
      invalidateQueries('post:');
      invalidateQueries('discover-viewer:');
      await refreshProfile();
      router.dismissAll();
      router.replace('/my-profile');
    } catch (error) { setError(errorText(error)); }
    finally { setSaving(false); inFlight.current = false; }
  };
  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator color="white" /></View>;
  if (!profileReady) return <View className="flex-1 bg-background justify-center items-center"><Text className="text-red-400 p-4">{t('Mobile.p30')}</Text><TouchableOpacity accessibilityRole="button" onPress={() => { setLoading(true); setError(''); setAttempt(value => value + 1); }}><Text className="text-rose-400 p-4">{t('Mobile.retry')}</Text></TouchableOpacity></View>;
  return <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-background">
    <Stack.Screen options={{ headerRight: () => <TouchableOpacity testID="profile-save" onPress={() => void handleSave()} disabled={saving} accessibilityRole="button" accessibilityLabel={t("保存个人资料")} style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>{saving ? <ActivityIndicator color="#f43f5e" /> : <Text className="text-rose-500 font-bold">{t("保存")}</Text>}</TouchableOpacity> }} />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <TouchableOpacity testID="profile-avatar" disabled={saving} onPress={() => void pickAvatar()} accessibilityRole="button" accessibilityLabel={t("选择头像")} className="items-center p-4 mb-4">
        <Image source={avatar?.uri || avatarUrl ? { uri: avatar?.uri || avatarUrl! } : require('../../../assets/icon.png')} style={{ width: 96, height: 96, borderRadius: 48 }} />
        <Text className="text-rose-400 mt-3">{t("Choose avatar")}</Text>
      </TouchableOpacity>
      {fields.map(([key, label, limit]) => {
        const presets = FIELD_PRESETS[key];
        return (
          <View key={key} className="mb-4">
            <Text className="text-muted-foreground mb-2">{t(label)}</Text>
            <TextInput testID={"profile-field-" + key} accessibilityLabel={t(label)} className="bg-card text-foreground p-3 rounded-lg border border-border" value={form[key]} onChangeText={value => setForm(current => ({ ...current, [key]: value }))} maxLength={limit} multiline={key === 'bio'} editable={!saving} autoCapitalize="none" style={key === 'bio' ? { minHeight: 96, textAlignVertical: 'top' } : undefined} />
            {presets && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2">
                <View className="flex-row gap-2">
                  {presets.map((preset) => {
                    const active = form[key].trim() === preset;
                    return (
                      <TouchableOpacity
                        key={preset}
                        disabled={saving}
                        onPress={() => setForm(current => ({ ...current, [key]: active ? '' : preset }))}
                        className={`px-3 py-1 rounded-full border ${active ? 'bg-purple-600 border-purple-500' : 'bg-card border-border'}`}
                      >
                        <Text className={`text-xs ${active ? 'text-white font-semibold' : 'text-muted-foreground'}`}>
                          {key === 'role' ? localizeRole(t, preset) : key === 'pronouns' ? localizePronouns(t, preset) : preset}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </ScrollView>
            )}
          </View>
        );
      })}
      {!!error && <Text accessibilityRole="alert" className="text-red-400 mb-4">{errorText(error)}</Text>}
    </ScrollView>
  </KeyboardAvoidingView>;
}
