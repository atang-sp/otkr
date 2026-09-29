import { View, Text, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../../utils/supabase';

export default function SettingsScreen() {
  const router = useRouter();

  const handleSignOut = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      Alert.alert('Error', error.message);
    } else {
      router.replace('/login');
    }
  };

  const SettingItem = ({ icon, title, route }: { icon: any, title: string, route?: any }) => (
    <TouchableOpacity 
      className="flex-row items-center p-4 border-b border-zinc-800 bg-black"
      onPress={() => route ? router.push(route) : null}
    >
      <View className="w-8 h-8 rounded-full bg-zinc-900 items-center justify-center mr-3">
        <Ionicons name={icon} size={18} color="#ffffff" />
      </View>
      <Text className="text-white text-base flex-1">{title}</Text>
      <Ionicons name="chevron-forward" size={20} color="#4b5563" />
    </TouchableOpacity>
  );

  return (
    <View className="flex-1 bg-black">
      <View className="flex-row items-center p-4 border-b border-zinc-800 pt-12 bg-black">
        <TouchableOpacity onPress={() => router.back()} className="mr-4">
          <Ionicons name="arrow-back" size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-white text-xl font-bold">Settings</Text>
      </View>

      <ScrollView className="flex-1">
        <View className="mt-4 border-t border-zinc-800">
          <SettingItem icon="person" title="Edit Profile" route="/settings/edit-profile" />
          <SettingItem icon="pricetag" title="Muted Tags" route="/settings/muted-tags" />
          <SettingItem icon="ban" title="Blocked Users" route="/settings/blocks" />
          <SettingItem icon="ticket" title="Invites" route="/settings/invites" />
          <SettingItem icon="key" title="Reset Password" route="/settings/reset-password" />
        </View>

        <TouchableOpacity 
          className="mt-8 mx-4 bg-zinc-900 border border-red-900/30 py-3 rounded-xl items-center"
          onPress={handleSignOut}
        >
          <Text className="text-red-500 font-bold text-base">Log Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
