import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, TouchableOpacity, View } from 'react-native';
import * as Linking from 'expo-linking';
import { useRouter } from 'expo-router';
import { completeAuthCallback } from '@otkr/api';
import { supabase } from '../../utils/supabase';
import { AppHeader } from '../../components/AccountNavigation';
import { useLanguage } from '../../components/Language';
export default function AuthCallback() {
  const url = Linking.useLinkingURL();
  const router = useRouter();
  const { t } = useLanguage();
  const [error, setError] = useState(false);
  const running = useRef(false);
  useEffect(() => {
    if (!url || running.current) return;
    running.current = true;
    void completeAuthCallback(supabase, url, Linking.createURL('/auth/callback')).then(({ recovery }) => {
      router.replace(recovery ? '/settings/reset-password' : '/(drawer)/(tabs)');
    }).catch(() => setError(true));
  }, [url, router]);
  return <View className="flex-1 bg-background"><AppHeader title={t('Auth.signIn')} />
    {error ? <View className="p-6"><Text className="text-red-400">{t('Operation failed. Please retry.')}</Text><TouchableOpacity onPress={() => router.replace('/login')} className="p-4"><Text className="text-rose-400">{t('Back to Sign In')}</Text></TouchableOpacity></View> : <ActivityIndicator style={{ marginTop: 40 }} color="#fb7185" />}
  </View>;
}
