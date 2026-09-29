import { View, Text, FlatList, ActivityIndicator, TouchableOpacity, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../utils/supabase';
import { useFocusEffect, useRouter } from 'expo-router';
import * as LucideIcons from 'lucide-react-native';

export default function AsksInboxScreen() {
  const [asks, setAsks] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState('');
  const router = useRouter();

  const fetchAsks = async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) {
      setLoading(false);
      return;
    }
    setUserId(userData.user.id);

    const { data } = await supabase
      .from('asks')
      .select('*, asker:asker_id(username, avatar_url)')
      .eq('recipient_id', userData.user.id)
      .eq('status', 'PENDING')
      .order('created_at', { ascending: false });

    if (data) setAsks(data);
    setLoading(false);
  };

  useFocusEffect(
    useCallback(() => {
      fetchAsks();
    }, [])
  );

  const handleAnswer = async (ask: any) => {
    if (!userId || !answerText.trim()) return;

    // First create a post answering the ask
    const { data: post, error } = await supabase
      .from('posts')
      .insert({
        author_id: userId,
        caption: answerText,
        visibility: 'public'
      })
      .select('id')
      .single();

    if (!error && post) {
      // Then update the ask status
      await supabase
        .from('asks')
        .update({ status: 'ANSWERED', post_id: post.id })
        .eq('id', ask.id);
      
      setAnsweringId(null);
      setAnswerText('');
      fetchAsks();
    }
  };

  const handleIgnore = async (askId: string) => {
    await supabase
      .from('asks')
      .update({ status: 'REJECTED' })
      .eq('id', askId);
    fetchAsks();
  };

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
        <Text className="text-foreground text-xl font-bold">Asks Inbox</Text>
      </View>

      <FlatList
        data={asks}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <View className="p-4 border-b border-border">
            <View className="flex-row items-center mb-2">
              <Text className="text-foreground font-bold text-base">
                {item.is_anonymous ? 'Anonymous' : item.asker?.username || 'Unknown'}
              </Text>
              <Text className="text-muted-foreground text-sm ml-2">asked:</Text>
            </View>
            <Text className="text-foreground text-lg mb-4">{item.content}</Text>

            {answeringId === item.id ? (
              <View>
                <TextInput
                  className="bg-card text-foreground px-3 py-2 rounded-lg border border-border min-h-[100px]"
                  placeholder="Type your answer..."
                  placeholderTextColor="#6b7280"
                  multiline
                  value={answerText}
                  onChangeText={setAnswerText}
                  autoFocus
                />
                <View className="flex-row justify-end mt-2 space-x-3">
                  <TouchableOpacity 
                    className="px-4 py-2"
                    onPress={() => {
                      setAnsweringId(null);
                      setAnswerText('');
                    }}
                  >
                    <Text className="text-muted-foreground font-bold">Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity 
                    className="bg-rose-500 px-4 py-2 rounded-full"
                    onPress={() => handleAnswer(item)}
                  >
                    <Text className="text-foreground font-bold">Answer</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View className="flex-row space-x-3">
                <TouchableOpacity 
                  className="bg-white px-4 py-2 rounded-full"
                  onPress={() => setAnsweringId(item.id)}
                >
                  <Text className="text-black font-bold">Answer</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  className="bg-muted px-4 py-2 rounded-full"
                  onPress={() => handleIgnore(item.id)}
                >
                  <Text className="text-muted-foreground font-bold">Ignore</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
        ListEmptyComponent={
          <View className="flex-1 justify-center items-center py-20">
            <LucideIcons.MailOpen size={48} color="#4b5563" />
            <Text className="text-muted-foreground mt-4 text-base">Your inbox is empty.</Text>
          </View>
        }
      />
    </View>
  );
}
