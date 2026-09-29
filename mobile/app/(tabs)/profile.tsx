/* eslint-disable */
import { View, Text, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { supabase } from '../../utils/supabase';
import { useEffect, useState } from 'react';
import ProfileView from '../../components/ProfileView';
import { Link } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';

export default function MyProfileScreen() {
  const [username, setUsername] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchMe();
  }, []);

  const fetchMe = async () => {
    const { data: authData } = await supabase.auth.getUser();
    if (authData?.user) {
      setCurrentUserId(authData.user.id);
      const { data: profile } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', authData.user.id)
        .single();
      
      if (profile) setUsername(profile.username);
    }
    setLoading(false);
  };

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert('Error signing out', error.message);
    }
  };

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  if (!username) {
    return (
      <View className="flex-1 bg-background justify-center items-center p-4">
        <Text className="text-foreground mb-4">Please log in to view your profile.</Text>
        <TouchableOpacity className="bg-rose-500 py-3 px-6 rounded-full" onPress={handleSignOut}>
          <Text className="text-foreground font-bold">Sign Out</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <View className="absolute top-4 right-4 z-10 flex-row items-center space-x-3">
        <Link href="/asks/inbox" asChild>
          <TouchableOpacity className="bg-muted p-2 rounded-full">
            <LucideIcons.Mail size={20} color="#ffffff" />
          </TouchableOpacity>
        </Link>
        <Link href="/settings" asChild>
          <TouchableOpacity className="bg-muted p-2 rounded-full">
            <LucideIcons.Settings size={20} color="#ffffff" />
          </TouchableOpacity>
        </Link>
        <TouchableOpacity className="bg-muted p-2 rounded-full" onPress={handleSignOut}>
          <LucideIcons.LogOut size={20} color="#ef4444" />
        </TouchableOpacity>
      </View>
      <ProfileView 
        username={username} 
        isCurrentUser={true} 
        currentUserId={currentUserId} 
      />
    </View>
  );
}
