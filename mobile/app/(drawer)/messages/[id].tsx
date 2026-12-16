import { useLanguage } from '../../../components/Language';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { View, Text, FlatList, ActivityIndicator, TextInput, TouchableOpacity, KeyboardAvoidingView, Keyboard } from 'react-native';
import { useLocalSearchParams, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState, useRef, useEffect } from 'react';
import { supabase } from '../../../utils/supabase';
import { Send } from 'lucide-react-native';
import { randomUUID } from 'expo-crypto';
import { markMessagesRead, mergeMessages, sendTextMessage, loadMessagePage, catchUpMessages, getConversationParticipants, type Message, type MessageCursor } from '@otkr/api';
import { observeForeground } from '../../../utils/foreground';
import { formatTime } from '../../../utils/time';
import { useColorScheme } from 'nativewind';
import { useQuery } from '../../../hooks/useQuery';
import { invalidateQueries, peekQuery, setQueryData } from '../../../utils/query-cache';
import { useAccountNavigation } from '../../../components/AccountNavigation';

type ChatState = { messages: Message[]; hasOlder: boolean };

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ChatConversation key={id} id={id} />;
}

function ChatConversation({ id }: { id: string }) {
  const { t, locale } = useLanguage();
  const { colorScheme } = useColorScheme();
  const headerHeight = useHeaderHeight();
  const { session, refreshUnread } = useAccountNavigation();
  const userId = session?.user.id ?? null;
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const foreground = useRef<ReturnType<typeof observeForeground> | null>(null);
  const pending = useRef<{ id: string; content: string } | null>(null);

  const chatKey = userId ? `chat:${id}:${userId}` : null;

  const markRead = useCallback(async (messages: Message[]) => {
    if (!userId || !foreground.current?.visible()) return;
    const unreadIds = messages.filter(item => !item.is_read && item.sender_id !== userId).map(item => item.id);
    if (!unreadIds.length) return;
    try {
      await markMessagesRead(supabase, userId, id, unreadIds);
      invalidateQueries('conversations:');
      void refreshUnread();
    } catch {
      setError(t('Chat.readError'));
    }
  }, [id, refreshUnread, t, userId]);

  const chat = useQuery<ChatState>(chatKey, async () => {
    const previous = peekQuery<ChatState>(chatKey as string);
    const newest = previous?.messages[0];
    let next: ChatState;
    if (previous && newest) {
      let messages = previous.messages;
      await catchUpMessages(supabase, id, newest, incoming => {
        messages = mergeMessages(messages, incoming, true);
      });
      next = { messages, hasOlder: previous.hasOlder };
    } else {
      const page = await loadMessagePage(supabase, id);
      next = { messages: page.messages, hasOlder: page.hasMore };
    }
    if (userId && foreground.current?.visible()) {
      const unreadIds = next.messages.filter(item => !item.is_read && item.sender_id !== userId).map(item => item.id);
      if (unreadIds.length) {
        await markMessagesRead(supabase, userId, id, unreadIds)
          .then(() => { invalidateQueries('conversations:'); void refreshUnread(); })
          .catch(() => { /* read receipts are best effort */ });
      }
    }
    return next;
  }, { staleTime: 30_000 });
  const { revalidate } = chat;

  const participants = useQuery(
    chatKey ? `conversation:${id}:${userId ?? ''}:participants` : null,
    () => getConversationParticipants(supabase, id),
    { staleTime: 300_000 },
  );
  const otherUsername = participants.data
    ? (participants.data.participant1_id === userId ? participants.data.participant2 : participants.data.participant1)?.username || null
    : null;

  const mergeIncoming = useCallback((incoming: Message[]) => {
    if (!chatKey) return;
    const current = peekQuery<ChatState>(chatKey);
    if (!current) {
      void revalidate();
      return;
    }
    setQueryData(chatKey, {
      messages: mergeMessages(current.messages, incoming, true),
      hasOlder: current.hasOlder,
    });
  }, [chatKey, revalidate]);

  useFocusEffect(useCallback(() => {
    active.current = true;
    const channel = supabase.channel('messages:' + id)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'conversation_id=eq.' + id }, payload => {
        if (!active.current || !('id' in payload.new)) return;
        const message = payload.new as Message;
        mergeIncoming([message]);
        void markRead([message]);
      }).subscribe(status => {
        if (status === 'SUBSCRIBED') void revalidate();
        if (active.current && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) setError(t('Chat.loadError'));
      });
    foreground.current = observeForeground(() => { void revalidate(); });
    return () => {
      active.current = false;
      foreground.current?.remove();
      foreground.current = null;
      void supabase.removeChannel(channel);
    };
  }, [id, markRead, mergeIncoming, revalidate, t]));

  const loadOlder = async () => {
    const state = chat.data;
    if (loadingOlder || !state?.hasOlder || !chatKey) return;
    const oldest: MessageCursor | undefined = state.messages[state.messages.length - 1];
    if (!oldest) return;
    setLoadingOlder(true);
    try {
      const page = await loadMessagePage(supabase, id, oldest);
      const current = peekQuery<ChatState>(chatKey) ?? state;
      setQueryData(chatKey, {
        messages: mergeMessages(current.messages, page.messages, true),
        hasOlder: page.hasMore,
      });
      setError('');
      await markRead(page.messages);
    } catch {
      setError(t('Chat.loadError'));
    } finally {
      setLoadingOlder(false);
    }
  };

  const sendMessage = async () => {
    if (!text.trim() || !userId || sending) return;
    setSending(true);
    const content = text.trim();
    setText('');
    Keyboard.dismiss();
    if (pending.current?.content !== content) pending.current = { id: randomUUID(), content };
    try {
      const message = await sendTextMessage(supabase, id, content, pending.current.id);
      pending.current = null;
      if (!active.current) return;
      mergeIncoming([message]);
      invalidateQueries('conversations:');
      setError('');
    } catch {
      if (alive.current) { setText(content); setError(t('Chat.sendError')); }
    } finally {
      setSending(false);
    }
  };

  const messages = chat.data?.messages ?? [];
  const errorMessage = chat.error ? t('Chat.loadError') : error;

  return <KeyboardAvoidingView className="flex-1 bg-background" behavior="padding" keyboardVerticalOffset={headerHeight}>
    <Stack.Screen options={{ title: otherUsername || t('Sidebar.messages'), headerStyle: { backgroundColor: '#000' }, headerTintColor: '#fff' }} />
    {!!errorMessage && <TouchableOpacity onPress={() => void revalidate()} accessibilityRole="button" className="p-3"><Text className="text-rose-400">{errorMessage} {t('Mobile.retry')}</Text></TouchableOpacity>}
    {chat.loading ? <View className="flex-1 justify-center items-center"><ActivityIndicator size="large" color={colorScheme === 'dark' ? '#ffffff' : '#000000'} /></View> : <FlatList
      testID="chat-history" data={messages} keyExtractor={item => item.id} inverted keyboardShouldPersistTaps="handled"
      ListFooterComponent={chat.data?.hasOlder ? <TouchableOpacity disabled={loadingOlder} onPress={() => void loadOlder()} accessibilityRole="button" className="p-4 items-center"><Text className="text-rose-400">{t(loadingOlder ? 'Chat.loadingHistory' : 'Chat.loadOlder')}</Text></TouchableOpacity> : null}
      renderItem={({ item }) => {
        const isMe = item.sender_id === userId;
        return <View className={'px-4 py-2 flex-row ' + (isMe ? 'justify-end' : 'justify-start')}>
          <View className={'max-w-[80%] rounded-2xl px-4 py-3 ' + (isMe ? 'bg-rose-600 rounded-tr-none' : 'bg-muted rounded-tl-none')}>
            <Text className="text-foreground text-base">{item.content}</Text>
            <Text className={'text-[10px] mt-1 ' + (isMe ? 'text-rose-200 text-right' : 'text-muted-foreground')}>{isMe && item.is_read ? t('Chat.read') + ' · ' : ''}{formatTime(item.created_at, locale)}</Text>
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
