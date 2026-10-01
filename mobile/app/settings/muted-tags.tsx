import { View, Text, FlatList, TouchableOpacity, ActivityIndicator, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { useEffect, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';
import { getMutedTags, muteTag, unmuteTag } from '@otkr/api';

export default function MutedTagsScreen() {
  const [tags, setTags] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newTag, setNewTag] = useState('');
  const router = useRouter();

  useEffect(() => {
    fetchTags();
  }, []);

  const fetchTags = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      try {
        const data = await getMutedTags(supabase, user.id);
        if (data) setTags(data);
      } catch (error) {
        console.error(error);
      }
    }
    setLoading(false);
  };

  const handleAddTag = async () => {
    const trimmed = newTag.trim().toLowerCase();
    if (!trimmed) return;
    
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      try {
        await muteTag(supabase, user.id, trimmed);
        setNewTag('');
        fetchTags();
      } catch (error) {
        console.error(error);
      }
    }
  };

  const handleRemove = async (tag: string) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      try {
        await unmuteTag(supabase, user.id, tag);
        fetchTags();
      } catch (error) {
        console.error(error);
      }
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
        <Text className="text-foreground text-xl font-bold">Muted Tags</Text>
      </View>

      <View className="p-4 flex-row border-b border-border">
        <TextInput
          className="flex-1 bg-card text-foreground px-4 py-2 rounded-l-lg border border-border"
          placeholder="Enter a tag to mute..."
          placeholderTextColor="#6b7280"
          value={newTag}
          onChangeText={setNewTag}
          autoCapitalize="none"
        />
        <TouchableOpacity 
          className="bg-rose-500 px-4 justify-center items-center rounded-r-lg"
          onPress={handleAddTag}
        >
          <Text className="text-foreground font-bold">Add</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={tags}
        keyExtractor={item => item.id}
        renderItem={({ item }) => (
          <View className="flex-row items-center p-4 border-b border-border">
            <Text className="text-foreground text-lg flex-1">#{item.tag}</Text>
            <View className="bg-muted px-2 py-1 rounded mr-3">
              <Text className="text-muted-foreground text-xs uppercase">{item.action}</Text>
            </View>
            <TouchableOpacity onPress={() => handleRemove(item.tag)}>
              <LucideIcons.Trash2 size={20} color="#ef4444" />
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={
          <View className="py-20 items-center">
            <Text className="text-muted-foreground">No muted tags.</Text>
          </View>
        }
      />
    </KeyboardAvoidingView>
  );
}
