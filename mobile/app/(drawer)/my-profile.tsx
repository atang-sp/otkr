import { useLanguage } from '../../components/Language';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { supabase } from '../../utils/supabase';
import { useCallback, useRef, useState } from 'react';
import ProfileView from '../../components/ProfileView';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAccountNavigation } from '../../components/AccountNavigation';

export default function MyProfileScreen() {
  const { t } = useLanguage();
  const { session } = useAccountNavigation();
  const userId = session?.user.id;
  const router = useRouter();
  const [username, setUsername] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const fetchMe = useCallback(async () => {
    const request = ++generation.current;
    setLoading(true); setFailed(false); setUsername(null);
    try {
      if (!userId) return;
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== userId) throw new Error('Session unavailable');
      const { data: profile, error } = await supabase.from('profiles').select('username').eq('id', user.id).single();
      if (error || !profile) throw new Error('Profile unavailable');
      if (request === generation.current) setUsername(profile.username);
    } catch { if (request === generation.current) setFailed(true); }
    finally { if (request === generation.current) setLoading(false); }
  }, [userId]);
  useFocusEffect(useCallback(() => { void fetchMe(); return () => { generation.current++; }; }, [fetchMe]));

  if (loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" color="#ffffff" /></View>;
  if (failed) return <View className="flex-1 bg-background justify-center items-center p-4">
    <Text testID="my-profile-load-error" className="text-red-400">{t('Loading failed. Please retry.')}</Text>
    <TouchableOpacity accessibilityRole="button" className="p-4" onPress={() => void fetchMe()}><Text className="text-foreground">{t('Retry')}</Text></TouchableOpacity>
  </View>;
  if (!username || !userId) return <View className="flex-1 bg-background justify-center items-center p-4">
    <Text className="text-foreground mb-4">{t('Please sign in again.')}</Text>
    <TouchableOpacity accessibilityRole="button" className="bg-rose-500 py-3 px-6 rounded-full" onPress={() => router.push('/login')}><Text className="text-foreground font-bold">{t('Auth.signIn')}</Text></TouchableOpacity>
  </View>;
  return <View className="flex-1 bg-background"><ProfileView username={username} currentUserId={userId} /></View>;
}
