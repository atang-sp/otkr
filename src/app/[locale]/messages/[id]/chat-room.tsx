"use client";

import { useState, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { sendMessage } from "./actions";
import { Link } from "@/i18n/routing";
import { ChevronLeft, SendHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { markMessagesRead, mergeMessages, loadMessagePage, catchUpMessages } from "@otkr/api";

type Message = {
  id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  created_at: string;
  is_read?: boolean;
};

type Profile = {
  id: string;
  username: string;
  avatar_url: string | null;
};

interface ChatRoomProps {
  conversationId: string;
  currentUserId: string;
  initialMessages: Message[];
  initialHasOlder?: boolean;
  otherUser: Profile;
}

export function ChatRoom({
  conversationId,
  currentUserId,
  initialMessages,
  initialHasOlder = false,
  otherUser,
}: ChatRoomProps) {
  const t = useTranslations("Chat");
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [content, setContent] = useState("");
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [supabase] = useState(() => createClient());
  const pending = useRef<{ id: string; content: string } | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const [hasOlder, setHasOlder] = useState(initialHasOlder);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const messageRef = useRef(messages);
  const generation = useRef(0);
  const olderBusy = useRef(false);
  const sendBusy = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const newestId = messages[messages.length - 1]?.id;


  // Scroll to bottom on initial load and when messages change
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [newestId]);

  useEffect(() => {
    let active = true;
    const epoch = ++generation.current;
    let refreshing = false;
    const valid = () => active && generation.current === epoch;
    const accept = (data: Message[]) => {
      if (!valid()) return;
      messageRef.current = mergeMessages(messageRef.current, data);
      setMessages(messageRef.current);
    };
    const markRead = async (data: Message[]) => {
      if (!valid() || document.visibilityState !== 'visible' || !document.hasFocus()) return;
      try { await markMessagesRead(supabase, currentUserId, conversationId, data.filter(message => message.sender_id !== currentUserId && !message.is_read).map(message => message.id)); }
      catch { if (valid()) setConnectionError(t('readError')); }
    };
    const refresh = async () => {
      if (refreshing || !valid()) return;
      refreshing = true;
      const newest = messageRef.current[messageRef.current.length - 1];
      try {
        if (newest) await catchUpMessages(supabase, conversationId, newest, accept, valid);
        const page = await loadMessagePage(supabase, conversationId);
        if (!valid()) return;
        accept(page.messages);
        if (!newest) setHasOlder(page.hasMore);
        setConnectionError('');
        await markRead(messageRef.current);
      } catch { if (valid()) setConnectionError(t('loadError')); }
      finally { refreshing = false; }
    };
    const channel = supabase.channel('conversation:' + conversationId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'conversation_id=eq.' + conversationId }, payload => {
        if (!valid() || !('id' in payload.new)) return;
        const message = payload.new as Message;
        accept([message]);
        void markRead([message]);
      }).subscribe(status => {
        if (status === 'SUBSCRIBED') void refresh();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') setConnectionError(t('loadError'));
      });
    const onFocus = () => { if (document.visibilityState === 'visible') void refresh(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    void refresh();
    return () => { active = false; generation.current++; window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); void supabase.removeChannel(channel); };
  }, [conversationId, currentUserId, supabase, t]);

  const loadOlder = async () => {
    if (olderBusy.current || !hasOlder) return;
    const oldest = messageRef.current[0];
    if (!oldest) return;
    const epoch = generation.current;
    olderBusy.current = true;
    setLoadingOlder(true);
    const previousHeight = scrollRef.current?.scrollHeight ?? 0;
    const previousTop = scrollRef.current?.scrollTop ?? 0;
    try {
      const page = await loadMessagePage(supabase, conversationId, oldest);
      if (generation.current !== epoch) return;
      messageRef.current = mergeMessages(messageRef.current, page.messages);
      setMessages(messageRef.current);
      setHasOlder(page.hasMore);
      requestAnimationFrame(() => {
        if (generation.current === epoch && scrollRef.current) scrollRef.current.scrollTop = previousTop + scrollRef.current.scrollHeight - previousHeight;
      });
      if (document.visibilityState === 'visible' && document.hasFocus()) await markMessagesRead(supabase, currentUserId, conversationId, page.messages.filter(item => item.sender_id !== currentUserId && !item.is_read).map(item => item.id));
    } catch { if (generation.current === epoch) setConnectionError(t('loadError')); }
    finally { olderBusy.current = false; setLoadingOlder(false); }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || sendBusy.current) return;
    sendBusy.current = true;
    const tempContent = content;
    setContent("");
    setIsSending(true);
    if (pending.current?.content !== tempContent.trim()) pending.current = { id: crypto.randomUUID(), content: tempContent.trim() };
    try {
      const result = await sendMessage(conversationId, tempContent, pending.current.id);
      if ('error' in result) throw new Error(result.error);
      pending.current = null;
      if (!alive.current) return;
      if (result.message) {
        messageRef.current = mergeMessages(messageRef.current, [result.message]);
        setMessages(messageRef.current);
      }
    } catch {
      if (alive.current) { setConnectionError(t('sendError')); setContent(tempContent); }
    } finally { sendBusy.current = false; setIsSending(false); }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-130px)] max-h-[800px] border rounded-lg bg-background overflow-hidden relative">
      {/* Header */}
      <div className="flex items-center gap-3 p-3 border-b bg-card">
        <Link href="/messages" className="p-2 -ml-2 rounded-full hover:bg-muted text-muted-foreground transition">
          <ChevronLeft className="w-5 h-5" />
        </Link>
        {otherUser.avatar_url ? (
          <Image
            src={otherUser.avatar_url}
            alt={otherUser.username}
            width={40}
            height={40}
            className="w-10 h-10 rounded-full object-cover"
          />
        ) : (
          <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold">
            {otherUser.username.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="font-semibold">{otherUser.username}</div>
      </div>

      {!!connectionError && <p role="alert" className="p-3 text-sm text-destructive">{connectionError}</p>}
      {/* Messages area */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 bg-muted/20"
      >
        {hasOlder && <Button variant="ghost" disabled={loadingOlder} onClick={loadOlder}>{loadingOlder ? t("loadingHistory") : t("loadOlder")}</Button>}
        {messages.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
            <p>{t("noMessagesYet")}</p>
            <p className="text-sm">{t("sayHiTo", { username: otherUser.username })}</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.sender_id === currentUserId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col max-w-[75%] ${
                  isMe ? "self-end items-end" : "self-start items-start"
                }`}
              >
                <div
                  className={`px-4 py-2 rounded-2xl ${
                    isMe
                      ? "bg-rose-500 text-white rounded-br-sm"
                      : "bg-muted border text-foreground rounded-bl-sm"
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                </div>
                <span className="text-[10px] text-muted-foreground mt-1 px-1">
                  {isMe && msg.is_read ? t('read') + ' · ' : ''}{new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            );
          })
        )}
      </div>

      {/* Input area */}
      <form
        onSubmit={handleSend}
        className="p-3 bg-card border-t flex items-center gap-2"
      >
        <Input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={t("typeMessage")}
          className="flex-1 bg-background"
          disabled={isSending}
          autoComplete="off"
          maxLength={10000}
        />
        <Button
          type="submit"
          size="icon"
          disabled={!content.trim() || isSending}
          className="bg-rose-500 hover:bg-rose-600 text-white shrink-0"
        >
          <SendHorizontal className="w-5 h-5" />
        </Button>
      </form>
    </div>
  );
}
