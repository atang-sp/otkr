import { useHeaderHeight } from 'expo-router/react-navigation';
/* eslint-disable */
import { View, Text, FlatList, ActivityIndicator, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, Keyboard } from 'react-native';
import { useLocalSearchParams, Stack, useRouter } from 'expo-router';
import { useEffect, useState, useRef } from 'react';
import { supabase } from '../../../utils/supabase';
import * as LucideIcons from 'lucide-react-native';

export default function ChatScreen() {
  const headerHeight = useHeaderHeight();
  const { id: idParam } = useLocalSearchParams();
  const id = idParam as string;
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const [otherUser, setOtherUser] = useState<any>(null);
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    fetchMessages();

    // Subscribe to realtime changes
    const channel = supabase
      .channel(`messages:${id}`)
      .on('postgres_changes', { 
        event: 'INSERT', 
        schema: 'public', 
        table: 'messages',
        filter: `conversation_id=eq.${id}`
      }, (payload) => {
        setMessages(prev => [payload.new, ...prev]);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [id]);

  const fetchMessages = async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) return;
    const currentUserId = userData.user.id;
    setUserId(currentUserId);

    // Fetch conversation to get other user info
    const { data: convData } = await supabase
      .from('conversations')
      .select('*, participant1:participant1_id(username), participant2:participant2_id(username)')
      .eq('id', id as string)
      .single();
      
    if (convData) {
      setOtherUser(convData.participant1_id === currentUserId ? convData.participant2 : convData.participant1);
    }

    // Fetch messages
    const { data } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', id)
      .order('created_at', { ascending: false }); // Render inverted

    if (data) setMessages(data);
    setLoading(false);
  };

  const sendMessage = async () => {
    if (!text.trim() || !userId) return;
    const messageContent = text.trim();
    setText('');
    Keyboard.dismiss();

    const { error } = await supabase
      .from('messages')
      .insert({
        conversation_id: id,
        sender_id: userId,
        content: messageContent,
      });
      
    if (error) {
      console.error('Error sending message:', error);
    }
  };

  return (
    <KeyboardAvoidingView 
      className="flex-1 bg-background"
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ title: otherUser?.username || 'Chat', headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
      
      {loading ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color="#ffffff" />
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          inverted
          renderItem={({ item }) => {
            const isMe = item.sender_id === userId;
            return (
              <View className={`px-4 py-2 flex-row ${isMe ? 'justify-end' : 'justify-start'}`}>
                <View className={`max-w-[80%] rounded-2xl px-4 py-3 ${isMe ? 'bg-rose-600 rounded-tr-none' : 'bg-muted rounded-tl-none'}`}>
                  <Text className="text-foreground text-base">{item.content}</Text>
                  <Text className={`text-[10px] mt-1 ${isMe ? 'text-rose-200 text-right' : 'text-muted-foreground'}`}>
                    {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                </View>
              </View>
            );
          }}
        />
      )}

      <View className="flex-row items-center p-3 border-t border-border bg-background">
        <TextInput
          className="flex-1 bg-card text-foreground rounded-full px-4 py-3 mr-2 text-base"
          placeholder="Message..."
          placeholderTextColor="#666"
          value={text}
          onChangeText={setText}
          multiline
        />
        <TouchableOpacity 
          onPress={sendMessage}
          disabled={!text.trim()}
          className={`w-12 h-12 rounded-full items-center justify-center ${text.trim() ? 'bg-rose-500' : 'bg-muted'}`}
        >
          <LucideIcons.Send size={20} color={text.trim() ? "white" : "#666"} />
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}
