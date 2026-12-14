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
  const { session } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const router = useRouter();
  const me = useQuery(
    userId ? `my-profile:${userId}` : null,
    async () => {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user || user.id !== userId) throw new Error('Session unavailable');
      const profile = await getProfile(supabase, user.id);
      return profile.username;
    },
    { staleTime: 60_000 },
  );

  if (!userId) return <View className="flex-1 bg-background justify-center items-center p-4">
    <Text className="text-foreground mb-4">{t('Please sign in again.')}</Text>
    <TouchableOpacity accessibilityRole="button" className="bg-rose-500 py-3 px-6 rounded-full" onPress={() => router.push('/login')}><Text className="text-foreground font-bold">{t('Auth.signIn')}</Text></TouchableOpacity>
  </View>;
  if (me.loading) return <View className="flex-1 bg-background justify-center items-center"><ActivityIndicator size="large" color="#ffffff" /></View>;
  if (me.error || !me.data) return <View className="flex-1 bg-background justify-center items-center p-4">
    <Text testID="my-profile-load-error" className="text-red-400">{t('Loading failed. Please retry.')}</Text>
    <TouchableOpacity accessibilityRole="button" className="p-4" onPress={() => void me.refresh()}><Text className="text-foreground">{t('Retry')}</Text></TouchableOpacity>
  </View>;
  return <View className="flex-1 bg-background"><ProfileView username={me.data} currentUserId={userId} /></View>;
}
