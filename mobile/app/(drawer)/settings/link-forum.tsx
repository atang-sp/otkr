import { useLanguage } from '../../../components/Language';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { useState } from 'react';
import { Stack, useRouter } from 'expo-router';
import { supabase } from '../../../utils/supabase';
import { claimShowcaseProfile, getShowcaseBySourceUsername, updateProfile } from '@otkr/api';
import { invalidateQueries } from '../../../utils/query-cache';
import { useAccountNavigation } from '../../../components/AccountNavigation';
import * as LucideIcons from 'lucide-react-native';

function truncateUtf16(value: string, maxUnits: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= maxUnits) return trimmed;
  let end = maxUnits;
  // Avoid splitting a UTF-16 surrogate pair.
  const code = trimmed.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return trimmed.slice(0, end).trimEnd();
}

export default function LinkForumScreen() {
  const { t, errorText } = useLanguage();
  const { session, refreshProfile } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const handleLink = async () => {
    const trimmed = username.trim();
    if (!trimmed) return;
    setLoading(true);
    setError('');
    setSuccess(false);
    try {
      const showcase = await getShowcaseBySourceUsername(supabase, 'discourse', trimmed);
      if (!showcase) {
        setError(t('Discover.linkNotFound'));
        return;
      }

      const claimed = await claimShowcaseProfile(supabase, 'discourse', trimmed);
      if (!claimed) {
        setError(t('Discover.linkNotFound'));
        return;
      }

      let prefillSaved = true;
      if (userId && showcase) {
        const prefill: Record<string, unknown> = {};
        if (showcase.bio) prefill.bio = truncateUtf16(showcase.bio, 160);
        if (showcase.role) prefill.role = truncateUtf16(showcase.role, 50);
        if (showcase.kinks?.length) {
          prefill.kinks = showcase.kinks
            .map(item => truncateUtf16(item, 100))
            .filter(Boolean)
            .slice(0, 50);
        }
        if (showcase.location_region) prefill.location_region = truncateUtf16(showcase.location_region, 100);
        if (showcase.avatar_url) prefill.avatar_url = showcase.avatar_url;
        if (Object.keys(prefill).length) {
          try {
            await updateProfile(supabase, userId, prefill);
            invalidateQueries('my-profile:');
            invalidateQueries('profile:');
            invalidateQueries('feed:');
            invalidateQueries('tag:');
            invalidateQueries('post:');
            invalidateQueries('discover-viewer:');
            await refreshProfile();
          } catch {
            prefillSaved = false;
          }
        }
      }

      setSuccess(true);
      Alert.alert(
        t('Discover.linkSuccess'),
        prefillSaved ? t('Discover.prefillFromForum') : t('Discover.prefillSaveFailed'),
        [
          { text: t('Profile.editProfile'), onPress: () => router.replace('/settings/edit-profile') },
          { text: t('Parity.ok'), style: 'cancel' },
        ],
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-background">
      <Stack.Screen options={{ title: t('关联论坛账号') }} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        <View className="items-center mb-6 mt-4">
          <View className="w-16 h-16 rounded-full bg-amber-500/20 items-center justify-center">
            <LucideIcons.Link size={32} color="#f59e0b" />
          </View>
        </View>

        <Text className="text-foreground text-lg font-bold text-center mb-2">
          {t('Discover.linkForum')}
        </Text>
        <Text className="text-muted-foreground text-sm text-center mb-8 px-4">
          {t('Discover.linkForumDesc')}
        </Text>

        <Text className="text-muted-foreground mb-2">{t('Discover.forumUsername')}</Text>
        <TextInput
          className="bg-card text-foreground p-3 rounded-lg border border-border mb-4"
          value={username}
          onChangeText={setUsername}
          placeholder={t('Discover.forumUsernamePlaceholder')}
          placeholderTextColor="#71717a"
          autoCapitalize="none"
          autoCorrect={false}
          editable={!loading && !success}
        />

        {!!error && (
          <Text className="text-red-400 text-sm mb-4">{error}</Text>
        )}

        {success ? (
          <View className="flex-row items-center justify-center bg-green-500/20 rounded-lg p-4">
            <LucideIcons.Check size={20} color="#22c55e" />
            <Text className="text-green-500 font-bold ml-2">{t('Discover.linkSuccess')}</Text>
          </View>
        ) : (
          <TouchableOpacity
            onPress={() => void handleLink()}
            disabled={loading || !username.trim()}
            className={`py-3 rounded-xl items-center ${!username.trim() ? 'bg-muted' : 'bg-rose-500'}`}
          >
            {loading ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text className="text-white font-bold text-base">{t('关联')}</Text>
            )}
          </TouchableOpacity>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
