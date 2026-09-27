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

type Message = {
  id: string;
  sender_id: string;
  content: string | null;
  image_url: string | null;
  created_at: string;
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
  otherUser: Profile;
}

export function ChatRoom({
  conversationId,
  currentUserId,
  initialMessages,
  otherUser,
}: ChatRoomProps) {
  const t = useTranslations("Chat");
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [content, setContent] = useState("");
  const [isSending, setIsSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const supabase = createClient();

  // Scroll to bottom on initial load and when messages change
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  // Supabase Realtime Subscription
  useEffect(() => {
    const channel = supabase
      .channel(`conversation:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const newMessage = payload.new as Message;
          setMessages((prev) => {
            // Prevent duplicate insertion if we just sent it and Optimistic UI added it
            if (prev.some((m) => m.id === newMessage.id)) return prev;
            return [...prev, newMessage];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversationId, supabase]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || isSending) return;

    const tempContent = content;
    setContent("");
    setIsSending(true);

    const result = await sendMessage(conversationId, tempContent);
    if (!result.success) {
      alert(result.error);
      setContent(tempContent); // Restore on error
    }
    
    setIsSending(false);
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

      {/* Messages area */}
      <div 
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 bg-muted/20"
      >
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
                  {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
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
