import { View, Text, FlatList, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useEffect, useState } from 'react';
import { supabase } from '../../utils/supabase';
import { useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';

export default function BottleTemplatesScreen() {
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    async function fetchTemplates() {
      const { data } = await supabase
        .from('bottle_templates')
        .select('*')
        .order('created_at', { ascending: false });
      if (data) setTemplates(data);
      setLoading(false);
    }
    fetchTemplates();
  }, []);

  if (loading) {
    return (
      <View className="flex-1 justify-center items-center bg-background">
        <ActivityIndicator size="large" color="#ffffff" />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-background">
      <View className="flex-row items-center p-4 border-b border-border pt-12">
        <TouchableOpacity onPress={() => router.back()} className="mr-4">
          <LucideIcons.ArrowLeft size={24} color="#ffffff" />
        </TouchableOpacity>
        <Text className="text-foreground text-xl font-bold">Choose a Template</Text>
      </View>

      <FlatList
        data={templates}
        keyExtractor={item => item.id}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <TouchableOpacity 
            className="bg-card border border-border rounded-xl p-5 mb-4"
            onPress={() => router.push(`/bottles/${item.id}`)}
          >
            <Text className="text-foreground font-bold text-lg mb-2">{item.title}</Text>
            {!!item.description && (
              <Text className="text-muted-foreground text-sm mb-3 line-clamp-2">{item.description}</Text>
            )}
            <Text className="text-zinc-500 text-xs mt-2">Used {item.usage_count || 0} times</Text>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View className="items-center justify-center py-20">
            <Text className="text-muted-foreground">No templates available.</Text>
          </View>
        }
      />
    </View>
  );
}
