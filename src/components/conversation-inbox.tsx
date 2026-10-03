"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { Link } from '@/i18n/routing';
import Image from 'next/image';
import { loadConversationPage, type ConversationSummary } from '@otkr/api';

export function ConversationInbox({ initialItems, initialHasMore, initialError, startError }: { initialItems: ConversationSummary[]; initialHasMore: boolean; initialError: boolean; startError: boolean }) {
  const t = useTranslations('Chat');
  const [client] = useState(() => createClient());
  const [items, setItems] = useState(initialItems);
  const snapshot = useRef(initialItems);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError ? t('loadError') : '');
  const generation = useRef(0);
  const mounted = useRef(false);
  const refresh = useCallback(async (older = false) => {
    const request = ++generation.current;
    setBusy(true);
    try {
      const next: ConversationSummary[] = [];
      let page;
      do {
        page = await loadConversationPage(client, older ? snapshot.current.at(-1) : next.at(-1));
        if (!mounted.current || request !== generation.current) return;
        next.push(...page.items);
      } while (!older && page.hasMore && next.length < snapshot.current.length);
      snapshot.current = older ? [...snapshot.current, ...next.filter(item => !snapshot.current.some(old => old.id === item.id))] : next;
      setItems(snapshot.current); setHasMore(page.hasMore); setError('');
    } catch { if (mounted.current && request === generation.current) setError(t('loadError')); }
    finally { if (mounted.current && request === generation.current) setBusy(false); }
  }, [client, t]);
  useEffect(() => {
    mounted.current = true;
    const reload = () => { if (document.visibilityState === 'visible') void refresh(); };
    const channel = client.channel('conversation-list')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, reload)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, reload)
      .subscribe(status => { if (status === 'SUBSCRIBED') reload(); if (mounted.current && ['CHANNEL_ERROR','TIMED_OUT'].includes(status)) setError(t('loadError')); });
    reload(); window.addEventListener('focus', reload); document.addEventListener('visibilitychange', reload);
    return () => { mounted.current = false; generation.current++; window.removeEventListener('focus', reload); document.removeEventListener('visibilitychange', reload); void client.removeChannel(channel); };
  }, [client, refresh, t]);
  return <div className="flex flex-col gap-2">
    {startError && <p role="alert" className="text-destructive">{t('startError')}</p>}
    {error && <button role="alert" onClick={() => void refresh()} className="text-destructive">{error} {t('retry')}</button>}
    {!items.length && !error && <p className="text-muted-foreground p-8 text-center">{t('noMessagesYet')}</p>}
    {items.map(item => <Link key={item.id} href={'/messages/' + item.id} className="flex items-center gap-4 p-4 rounded-lg border bg-card hover:bg-accent/50">
      {item.avatar_url ? <Image src={item.avatar_url} alt={item.username} width={48} height={48} className="rounded-full object-cover" /> : <span className="w-12 h-12 rounded-full bg-muted grid place-items-center">{item.username.charAt(0).toUpperCase()}</span>}
      <span className="flex-1 min-w-0"><strong>{item.username}</strong><span className="block truncate text-sm text-muted-foreground">{item.last_message_content}</span></span>
      {item.unread_count > 0 && <span aria-label={t('unreadCount', { count: item.unread_count })} className="bg-rose-500 text-white rounded-full px-2">{item.unread_count}</span>}
    </Link>)}
    {hasMore && <button disabled={busy} onClick={() => void refresh(true)} className="p-3 text-rose-500">{t(busy ? 'loadingHistory' : 'loadOlder')}</button>}
  </div>;
}
