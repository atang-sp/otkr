import { Stack, useLocalSearchParams } from 'expo-router';
import ProfileView from '../../../components/ProfileView';
import { useAccountNavigation } from '../../../components/AccountNavigation';

export default function UserProfileScreen() {
  const params = useLocalSearchParams<{ username?: string | string[] }>();
  const username = Array.isArray(params.username) ? params.username[0] || '' : params.username || '';
  const { session } = useAccountNavigation();
  return <>
    <Stack.Screen options={{ title: `@${username}`, headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
    <ProfileView username={username} currentUserId={session?.user.id || null} />
  </>;
}
