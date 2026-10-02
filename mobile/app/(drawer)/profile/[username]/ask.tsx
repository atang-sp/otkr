import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useState, useEffect } from 'react';
import { supabase } from '../../../../utils/supabase';
import * as LucideIcons from 'lucide-react-native';
import { getProfileByUsername, createAsk } from '@otkr/api';

export default function AskScreen() {
  const { username } = useLocalSearchParams();
  const headerHeight = useHeaderHeight();
  const router = useRouter();
  const [content, setContent] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);
  const [targetUserId, setTargetUserId] = useState<string | null>(null);

  useEffect(() => {
    const fetchUser = async () => {
      try {
        const data = await getProfileByUsername(supabase, String(username));
        if (data) setTargetUserId(data.id);
      } catch (error) {
        console.error(error);
      }
    };
    fetchUser();
  }, [username]);

  const handleSubmit = async () => {
    if (!content.trim()) return;
    if (!targetUserId) {
      Alert.alert('Error', 'User not found.');
      return;
    }

    setLoading(true);

    const { data: userData } = await supabase.auth.getUser();
    const currentUserId = userData?.user?.id;

    if (!currentUserId) {
      Alert.alert('Error', 'You must be logged in to send an ask.');
      setLoading(false);
      return;
    }

    try {
      await createAsk(supabase, {
        recipient_id: targetUserId,
        asker_id: currentUserId,
        content: content.trim(),
        is_anonymous: isAnonymous,
      });

      setLoading(false);
      Alert.alert('Success', 'Your ask has been sent!');
      router.back();
    } catch (error: any) {
      setLoading(false);
      Alert.alert('Error', error.message);
    }
  };

  return (
    <KeyboardAvoidingView 
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ title: `Ask @${username}`, headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      
      <View className="flex-1 p-4">
        <Text className="text-xl font-bold text-foreground mb-4">Send a question to @{username}</Text>
        
        <TextInput
          className="bg-card text-foreground rounded-xl px-4 py-4 mb-4 text-base"
          placeholder="Ask something..."
          placeholderTextColor="#666"
          value={content}
          onChangeText={setContent}
          multiline
          style={{ minHeight: 150, textAlignVertical: 'top' }}
        />

        <TouchableOpacity 
          className="flex-row items-center mb-6"
          onPress={() => setIsAnonymous(!isAnonymous)}
        >
          {isAnonymous ? (
            <LucideIcons.CheckSquare size={24} color="#f43f5e" />
          ) : (
            <LucideIcons.Square size={24} color="#9ca3af" />
          )}
          <Text className="text-foreground ml-2 text-base">Ask Anonymously</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          className={`py-4 rounded-full items-center ${content.trim() ? 'bg-rose-500' : 'bg-muted'}`}
          onPress={handleSubmit}
          disabled={!content.trim() || loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className={`font-bold text-base ${content.trim() ? 'text-foreground' : 'text-muted-foreground'}`}>
              Send Ask
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
