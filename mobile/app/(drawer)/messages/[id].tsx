import { useLanguage } from '../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, FlatList, ActivityIndicator, TextInput, TouchableOpacity, KeyboardAvoidingView, Platform, Keyboard } from 'react-native';
import { useLocalSearchParams, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState, useRef, useEffect } from 'react';
import { supabase } from '../../../utils/supabase';
import { Send } from 'lucide-react-native';
import { randomUUID } from 'expo-crypto';
import { markMessagesRead, mergeMessages, sendTextMessage, loadMessagePage, catchUpMessages, type Message } from '@otkr/api';
import { observeForeground } from '../../../utils/foreground';

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ChatConversation key={id} id={id} />;
}

function ChatConversation({ id }: { id: string }) {
  const { t } = useLanguage();
  const headerHeight = useHeaderHeight();
  const [messages, setMessages] = useState<Message[]>([]);
  const messageRef = useRef<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [userId, setUserId] = useState<string | null>(null);
  const currentUser = useRef<string | null>(null);
  const [otherUsername, setOtherUsername] = useState<string | null>(null);
  const active = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const generation = useRef(0);
  const foreground = useRef<ReturnType<typeof observeForeground> | null>(null);
  const refreshBusy = useRef<number | null>(null);
  const olderBusy = useRef(false);
  const sendBusy = useRef(false);
  const pending = useRef<{ id: string; content: string } | null>(null);
  const valid = useCallback((epoch: number) => active.current && generation.current === epoch, []);
  const accept = useCallback((data: Message[], epoch: number) => {
    if (!valid(epoch)) return;
    messageRef.current = mergeMessages(messageRef.current, data, true);
    setMessages(messageRef.current);
  }, [valid]);
  const markRead = useCallback(async (data: Message[], epoch: number) => {
    if (!valid(epoch) || !foreground.current?.visible() || !currentUser.current) return;
    await markMessagesRead(supabase, currentUser.current, id, data.filter(item => !item.is_read && item.sender_id !== currentUser.current).map(item => item.id));
  }, [id, valid]);

  const refresh = useCallback(async (epoch: number) => {
    if (refreshBusy.current === epoch || !valid(epoch)) return;
    refreshBusy.current = epoch;
    const newest = messageRef.current[0];
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error('Authentication unavailable');
      if (!valid(epoch)) return;
      currentUser.current = auth.user.id;
      setUserId(auth.user.id);
      const { data: conv, error: convError } = await supabase.from('conversations')
        .select('participant1_id, participant2_id, participant1:profiles!conversations_participant1_id_fkey(username), participant2:profiles!conversations_participant2_id_fkey(username)').eq('id', id).single();
      if (convError || !conv) throw new Error('Conversation unavailable');
      if (!valid(epoch)) return;
      setOtherUsername((conv.participant1_id === auth.user.id ? conv.participant2 : conv.participant1)?.username || null);
      if (newest) await catchUpMessages(supabase, id, newest, data => accept(data, epoch), () => valid(epoch));
      const page = await loadMessagePage(supabase, id);
      if (!valid(epoch)) return;
      accept(page.messages, epoch);
      if (!newest) setHasOlder(page.hasMore);
      setError('');
      await markRead(messageRef.current, epoch);
    } catch { if (valid(epoch)) setError(t('Chat.loadError')); }
    finally { if (refreshBusy.current === epoch) refreshBusy.current = null; if (valid(epoch)) setLoading(false); }
  }, [id, valid, accept, markRead, t]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    const epoch = ++generation.current;
    void refresh(epoch);
    const channel = supabase.channel('messages:' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'conversation_id=eq.' + id }, payload => {
        if (!valid(epoch) || !('id' in payload.new)) return;
        const message = payload.new as Message;
        accept([message], epoch);
        void markRead([message], epoch).catch(() => { if (valid(epoch)) setError(t('Chat.readError')); });
      }).subscribe(status => {
        if (status === 'SUBSCRIBED') void refresh(epoch);
        if (valid(epoch) && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) setError(t('Chat.loadError'));
      });
    foreground.current = observeForeground(() => { void refresh(epoch); });
    return () => { active.current = false; generation.current++; foreground.current?.remove(); foreground.current = null; void supabase.removeChannel(channel); };
  }, [id, refresh, valid, accept, markRead, t]));

  const loadOlder = async () => {
    if (olderBusy.current || !hasOlder) return;
    const oldest = messageRef.current[messageRef.current.length - 1];
    if (!oldest) return;
    const epoch = generation.current;
    olderBusy.current = true;
    setLoadingOlder(true);
    try {
      const page = await loadMessagePage(supabase, id, oldest);
      if (!valid(epoch)) return;
      accept(page.messages, epoch);
      setHasOlder(page.hasMore);
      setError('');
      await markRead(page.messages, epoch);
    } catch { if (valid(epoch)) setError(t('Chat.loadError')); }
    finally { olderBusy.current = false; setLoadingOlder(false); }
  };

  const sendMessage = async () => {
    if (!text.trim() || !userId || sendBusy.current) return;
    sendBusy.current = true;
    setSending(true);
    const content = text.trim();
    setText('');
    Keyboard.dismiss();
    if (pending.current?.content !== content) pending.current = { id: randomUUID(), content };
    try {
      const message = await sendTextMessage(supabase, id, content, pending.current.id);
      pending.current = null;
      if (!active.current) return;
      accept([message], generation.current);
      setError('');
    } catch { if (alive.current) { setText(content); setError(t('Chat.sendError')); } }
    finally { sendBusy.current = false; setSending(false); }
  };

  return <KeyboardAvoidingView className="flex-1 bg-background" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerHeight}>
    <Stack.Screen options={{ title: otherUsername || t('Sidebar.messages'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
    {!!error && <TouchableOpacity onPress={() => void refresh(generation.current)} accessibilityRole="button" className="p-3"><Text className="text-rose-400">{error} {t('Mobile.retry')}</Text></TouchableOpacity>}
    {loading ? <View className="flex-1 justify-center items-center"><ActivityIndicator size="large" color="#ffffff" /></View> : <FlatList
      testID="chat-history" data={messages} keyExtractor={item => item.id} inverted keyboardShouldPersistTaps="handled"
      ListFooterComponent={hasOlder ? <TouchableOpacity disabled={loadingOlder} onPress={() => void loadOlder()} accessibilityRole="button" className="p-4 items-center"><Text className="text-rose-400">{t(loadingOlder ? 'Chat.loadingHistory' : 'Chat.loadOlder')}</Text></TouchableOpacity> : null}
      renderItem={({ item }) => {
        const isMe = item.sender_id === userId;
        return <View className={'px-4 py-2 flex-row ' + (isMe ? 'justify-end' : 'justify-start')}>
          <View className={'max-w-[80%] rounded-2xl px-4 py-3 ' + (isMe ? 'bg-rose-600 rounded-tr-none' : 'bg-muted rounded-tl-none')}>
            <Text className="text-foreground text-base">{item.content}</Text>
            <Text className={'text-[10px] mt-1 ' + (isMe ? 'text-rose-200 text-right' : 'text-muted-foreground')}>{isMe && item.is_read ? t('Chat.read') + ' · ' : ''}{new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
          </View>
        </View>;
      }} />}
    <View className="flex-row items-center p-3 border-t border-border bg-background">
      <TextInput testID="chat-input" className="flex-1 bg-card text-foreground rounded-full px-4 py-3 mr-2 text-base" placeholder={t('Chat.typeMessage')} placeholderTextColor="#666" value={text} onChangeText={setText} multiline maxLength={10000} editable={!sending} />
      <TouchableOpacity testID="chat-send" accessibilityRole="button" accessibilityLabel={t('Chat.send')} onPress={() => void sendMessage()} disabled={!text.trim() || sending} className={'w-12 h-12 rounded-full items-center justify-center ' + (text.trim() ? 'bg-rose-500' : 'bg-muted')}>
        <Send size={20} color={text.trim() ? 'white' : '#666'} />
      </TouchableOpacity>
    </View>
  </KeyboardAvoidingView>;
}
