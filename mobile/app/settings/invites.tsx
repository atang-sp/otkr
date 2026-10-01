import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, Alert, Clipboard } from 'react-native';
import { useEffect, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import * as ClipboardExpo from 'expo-clipboard';
import { getInvites, createInviteCode } from '@otkr/api';

export default function InvitesScreen() {
  const [invites, setInvites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    fetchInvites();
  }, []);

  const fetchInvites = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      try {
        const data = await getInvites(supabase, user.id);
        if (data) setInvites(data);
      } catch (error) {
        console.error(error);
      }
    }
    setLoading(false);
  };

  const generateInvite = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      const code = Math.random().toString(36).substring(2, 10).toUpperCase();
      try {
        await createInviteCode(supabase, user.id, code);
        fetchInvites();
      } catch (error) {
        console.error(error);
      }
    }
  };

  const copyToClipboard = async (text: string) => {
    try {
      if (ClipboardExpo && ClipboardExpo.setStringAsync) {
        await ClipboardExpo.setStringAsync(text);
      } else {
        Clipboard.setString(text);
      }
      Alert.alert('Copied', 'Invite code copied to clipboard');
    } catch(e) {
      // Fallback
      Alert.alert('Error', 'Failed to copy');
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
    <View className="flex-1 bg-background">
      <View className="flex-row items-center p-4 border-b border-border pt-12">
        <TouchableOpacity onPress={() => router.back()} className="mr-4">
          <LucideIcons.ArrowLeft size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-foreground text-xl font-bold flex-1">Invites</Text>
        <TouchableOpacity onPress={generateInvite}>
          <Text className="text-rose-500 font-bold text-base">Generate</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={invites}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <TouchableOpacity 
            className="flex-row items-center justify-between p-4 border-b border-border"
            onPress={() => copyToClipboard(item.code)}
          >
            <View>
              <Text className={`font-mono text-lg font-bold ${item.used_by ? 'text-muted-foreground line-through' : 'text-foreground'}`}>
                {item.code}
              </Text>
              <Text className="text-muted-foreground text-xs mt-1">
                {new Date(item.created_at).toLocaleDateString()}
              </Text>
            </View>
            <View>
              {item.used_by ? (
                <View className="bg-muted px-3 py-1 rounded-full">
                  <Text className="text-muted-foreground text-xs font-bold">Used</Text>
                </View>
              ) : (
                <LucideIcons.Copy size={20} color="#9ca3af" />
              )}
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View className="py-20 items-center">
            <Text className="text-muted-foreground">You haven't generated any invites yet.</Text>
          </View>
        }
      />
    </View>
  );
}
