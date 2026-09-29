import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { supabase } from '../../utils/supabase';
import ProfileView from '../../components/ProfileView';

export default function UserProfileScreen() {
  const { username } = useLocalSearchParams();
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [currentUserUsername, setCurrentUserUsername] = useState<string | null>(null);

  useEffect(() => {
    const fetchUser = async () => {
      const { data } = await supabase.auth.getUser();
      if (data?.user) {
        setCurrentUserId(data.user.id);
        const { data: profile } = await supabase.from('profiles').select('username').eq('id', data.user.id).single();
        if (profile) {
          setCurrentUserUsername(profile.username);
        }
      }
    };
    fetchUser();
  }, []);

  const isCurrentUser = currentUserUsername === username;

  return (
    <>
      <Stack.Screen options={{ title: `@${username}`, headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      <ProfileView 
        username={username as string} 
        isCurrentUser={isCurrentUser} 
        currentUserId={currentUserId} 
      />
    </>
  );
}
