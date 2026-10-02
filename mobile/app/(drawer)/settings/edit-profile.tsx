import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useState, useEffect } from 'react';
import { supabase } from '../../../utils/supabase';
import { Stack } from 'expo-router';
import { getProfile, updateProfile } from '@otkr/api';
import type { Database } from '@otkr/types';

export default function EditProfileScreen() {
  const [profile, setProfile] = useState<Database['public']['Tables']['profiles']['Row'] | null>(null);
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const headerHeight = useHeaderHeight();

  useEffect(() => {
    async function fetchProfile() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        try {
          const data = await getProfile(supabase, user.id);
          if (data) {
            setProfile(data);
            setUsername(data.username || '');
            setBio(data.bio || '');
            setAvatarUrl(data.avatar_url || '');
          }
        } catch (error) {
          console.error("Error fetching profile", error);
        }
      }
      setLoading(false);
    }
    fetchProfile();
  }, []);

  const handleSave = async () => {
    if (!profile) return;
    setSaving(true);
    try {
      await updateProfile(supabase, profile.id, {
        username: username,
        bio,
        avatar_url: avatarUrl,
      });
      setSaving(false);
      Alert.alert('Success', 'Profile updated!');
    } catch (error: any) {
      setSaving(false);
      Alert.alert('Error', error.message);
    }
  };

  if (loading) {
    return (
      <View className="flex-1 bg-background justify-center items-center">
        <ActivityIndicator color="white" />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView keyboardVerticalOffset={headerHeight} behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1 bg-background">
      <Stack.Screen options={{ headerRight: () => (<TouchableOpacity onPress={handleSave} disabled={saving} accessibilityRole="button" accessibilityLabel="保存个人资料" style={{ minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}>{saving ? <ActivityIndicator color="#f43f5e" /> : <Text className="text-rose-500 font-bold">保存</Text>}</TouchableOpacity>) }} />

      <ScrollView keyboardShouldPersistTaps="handled" className="p-4">
        <View className="mb-4">
          <Text className="text-muted-foreground mb-2 font-medium">Username</Text>
          <TextInput
            className="bg-card text-foreground px-3 py-3 rounded-lg border border-border"
            value={username}
            onChangeText={setUsername}
            placeholderTextColor="#6b7280"
          />
        </View>

        <View className="mb-4">
          <Text className="text-muted-foreground mb-2 font-medium">Bio</Text>
          <TextInput
            className="bg-card text-foreground px-3 py-3 rounded-lg border border-border h-24"
            value={bio}
            onChangeText={setBio}
            multiline
            placeholderTextColor="#6b7280"
          />
        </View>

        <View className="mb-4">
          <Text className="text-muted-foreground mb-2 font-medium">Avatar URL</Text>
          <TextInput
            className="bg-card text-foreground px-3 py-3 rounded-lg border border-border"
            value={avatarUrl}
            onChangeText={setAvatarUrl}
            placeholderTextColor="#6b7280"
            autoCapitalize="none"
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
