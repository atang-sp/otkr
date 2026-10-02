import { View, Text, TouchableOpacity, ScrollView, Alert } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import { supabase } from '../../../utils/supabase';

function SettingItem ({ IconComponent, title, route }: { IconComponent: typeof LucideIcons.User, title: string, route: Href }) {
  const router = useRouter();
  return (
    <TouchableOpacity 
      className="flex-row items-center p-4 border-b border-border bg-background"
      onPress={() => route ? router.push(route) : null}
    >
      <View className="w-8 h-8 rounded-full bg-card items-center justify-center mr-3">
        <IconComponent size={18} color="#fafafa" />
      </View>
      <Text className="text-foreground text-base flex-1">{title}</Text>
      <LucideIcons.ChevronRight size={20} color="#4b5563" />
    </TouchableOpacity>
  );
}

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



  return (
    <View className="flex-1 bg-background">

      <ScrollView className="flex-1">
        <View className="mt-4 border-t border-border">
          <SettingItem IconComponent={LucideIcons.User} title="Edit Profile" route="/settings/edit-profile" />
          <SettingItem IconComponent={LucideIcons.Tag} title="Muted Tags" route="/settings/muted-tags" />
          <SettingItem IconComponent={LucideIcons.Ban} title="Blocked Users" route="/settings/blocks" />
          <SettingItem IconComponent={LucideIcons.Ticket} title="Invites" route="/settings/invites" />
          <SettingItem IconComponent={LucideIcons.Key} title="Reset Password" route="/settings/reset-password" />
        </View>

        <TouchableOpacity 
          className="mt-8 mx-4 bg-card border border-red-900/30 py-3 rounded-xl items-center"
          onPress={handleSignOut}
        >
          <Text className="text-red-500 font-bold text-base">Log Out</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}
