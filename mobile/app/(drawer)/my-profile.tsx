import { useLanguage } from '../../components/Language';
import { View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { supabase } from '../../utils/supabase';
import ProfileView from '../../components/ProfileView';
import { useRouter } from 'expo-router';
import { useAccountNavigation } from '../../components/AccountNavigation';
import { useQuery } from '../../hooks/useQuery';
import { getProfile } from '@otkr/api';

export default function MyProfileScreen() {
  const { t } = useLanguage();
  const { session, profile } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const cachedUsername = profile?.id === userId ? profile.username : null;
  const router = useRouter();
  const me = useQuery(
    userId && !cachedUsername ? `my-profile:${userId}` : null,
    async () => {
      if (!userId) throw new Error('Session unavailable');
      const next = await getProfile(supabase, userId);
      return next.username;
    },
    { staleTime: 60_000 },
  );
  const username = cachedUsername ?? me.data ?? null;

  if (!userId) return <View className="flex-1 bg-background justify-center items-center p-4">
    <Text className="text-foreground mb-4">{t('Please sign in again.')}</Text>
    <TouchableOpacity accessibilityRole="button" className="bg-rose-500 py-3 px-6 rounded-full" onPress={() => router.push('/login')}><Text className="text-foreground font-bold">{t('Auth.signIn')}</Text></TouchableOpacity>
  </View>;
  if (!username && me.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" color="#ffffff" /></View>;
  if (!username) return <View className="flex-1 bg-background justify-center items-center p-4">
    <Text testID="my-profile-load-error" className="text-red-400">{t('Loading failed. Please retry.')}</Text>
    <TouchableOpacity accessibilityRole="button" className="p-4" onPress={() => void me.refresh()}><Text className="text-foreground">{t('Retry')}</Text></TouchableOpacity>
  </View>;
  return <View className="flex-1 bg-background"><ProfileView username={username} currentUserId={userId} /></View>;
}
