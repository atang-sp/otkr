import { View, Text, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useState, useEffect } from 'react';
import { supabase } from '../../../utils/supabase';
import { Ionicons } from '@expo/vector-icons';

export default function AskScreen() {
  const { username } = useLocalSearchParams();
  const router = useRouter();
  const [content, setContent] = useState('');
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [loading, setLoading] = useState(false);
  const [targetUserId, setTargetUserId] = useState<string | null>(null);

  useEffect(() => {
    const fetchUser = async () => {
      const { data } = await supabase.from('profiles').select('id').eq('username', username).single();
      if (data) setTargetUserId(data.id);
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

    if (!currentUserId && !isAnonymous) {
      Alert.alert('Error', 'You must be logged in to send a non-anonymous ask.');
      setLoading(false);
      return;
    }

    const { error } = await supabase.from('asks').insert({
      receiver_id: targetUserId,
      asker_id: isAnonymous ? null : currentUserId,
      content: content.trim(),
      is_anonymous: isAnonymous,
    });

    setLoading(false);

    if (error) {
      Alert.alert('Error', error.message);
    } else {
      Alert.alert('Success', 'Your ask has been sent!');
      router.back();
    }
  };

  return (
    <KeyboardAvoidingView 
      className="flex-1 bg-black"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <Stack.Screen options={{ title: `Ask @${username}`, headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      
      <View className="flex-1 p-4">
        <Text className="text-xl font-bold text-white mb-4">Send a question to @{username}</Text>
        
        <TextInput
          className="bg-zinc-900 text-white rounded-xl px-4 py-4 mb-4 text-base"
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
          <Ionicons 
            name={isAnonymous ? 'checkbox' : 'square-outline'} 
            size={24} 
            color={isAnonymous ? '#f43f5e' : '#9ca3af'} 
          />
          <Text className="text-white ml-2 text-base">Ask Anonymously</Text>
        </TouchableOpacity>

        <TouchableOpacity 
          className={`py-4 rounded-full items-center ${content.trim() ? 'bg-rose-500' : 'bg-zinc-800'}`}
          onPress={handleSubmit}
          disabled={!content.trim() || loading}
        >
          {loading ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text className={`font-bold text-base ${content.trim() ? 'text-white' : 'text-gray-500'}`}>
              Send Ask
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
