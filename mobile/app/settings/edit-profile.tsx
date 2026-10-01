import { View, Text, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, ActivityIndicator, Alert, ScrollView } from 'react-native';
import { useState, useEffect } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import { getProfile, updateProfile } from '@otkr/api';
import type { Database } from '@otkr/types';

export default function EditProfileScreen() {
  const [profile, setProfile] = useState<Database['public']['Tables']['profiles']['Row'] | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const router = useRouter();

  useEffect(() => {
    async function fetchProfile() {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        try {
          const data = await getProfile(supabase, user.id);
          if (data) {
            setProfile(data);
            setDisplayName(data.display_name || '');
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
        display_name: displayName,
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
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-background">
      <View className="flex-row items-center p-4 border-b border-border pt-12">
        <TouchableOpacity onPress={() => router.back()} className="mr-4">
          <LucideIcons.ArrowLeft size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-foreground text-xl font-bold flex-1">Edit Profile</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color="#f43f5e" /> : <Text className="text-rose-500 font-bold text-base">Save</Text>}
        </TouchableOpacity>
      </View>

      <ScrollView className="p-4">
        <View className="mb-4">
          <Text className="text-muted-foreground mb-2 font-medium">Display Name</Text>
          <TextInput
            className="bg-card text-foreground px-3 py-3 rounded-lg border border-border"
            value={displayName}
            onChangeText={setDisplayName}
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
