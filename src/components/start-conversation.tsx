"use client";
import { useEffect, useState } from 'react';
import { getOrCreateConversation } from '@otkr/api';
import { createClient } from '@/lib/supabase/client';
import { Link, useRouter } from '@/i18n/routing';
import { useInterfaceText } from '@/hooks/use-interface-text';

// This runs only after navigation mounts the client page, never during an RSC
// request or a Link prefetch. The shared operation handles concurrent creation.
export function StartConversation({ targetId }: { targetId: string }) {
  const ui = useInterfaceText();
  const router = useRouter();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void getOrCreateConversation(createClient(), targetId)
      .then(conversation => { if (active) router.replace('/messages/' + conversation.id); })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [targetId, attempt, router]);
  return <div className="p-6 space-y-4">
    <p role={error ? 'alert' : 'status'}>{ui(error ? 'Chat.startError' : 'Notifications.loading')}</p>
    {error && <button onClick={() => { setError(false); setAttempt(value => value + 1); }} className="text-rose-500">{ui('Chat.retry')}</button>}
    <Link href="/messages" className="block text-rose-500">{ui('Mobile.back')}</Link>
  </div>;
}
