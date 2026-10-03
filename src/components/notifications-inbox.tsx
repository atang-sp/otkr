"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { createClient } from '@/lib/supabase/client';
import { Link } from '@/i18n/routing';
import { loadNotificationPage, markNotificationsRead, mergeMessages, notificationTarget, notificationTextKey, type NotificationItem } from '@otkr/api';

export function NotificationsInbox({ userId, initialItems, initialHasMore, initialError }: { userId: string; initialItems: NotificationItem[]; initialHasMore: boolean; initialError: boolean }) {
  const t = useTranslations('Notifications');
  const [client] = useState(() => createClient());
  const [items, setItems] = useState(initialItems);
  const snapshot = useRef(initialItems);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [error, setError] = useState(initialError ? t('loadError') : '');
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const mounted = useRef(false);
  const refresh = useCallback(async (older = false) => {
    const request = ++generation.current;
    setBusy(true);
    try {
      const next: NotificationItem[] = [];
      let page;
      do {
        page = await loadNotificationPage(client, userId, older ? snapshot.current.at(-1) : next.at(-1));
        if (!mounted.current || request !== generation.current) return;
        next.push(...page.items);
      } while (!older && page.hasMore && next.length < snapshot.current.length);
      snapshot.current = older ? mergeMessages(snapshot.current, next, true) : next;
      setItems(snapshot.current); setHasMore(page.hasMore); setError('');
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        try { await markNotificationsRead(client, userId, next.filter(item => !item.is_read).map(item => item.id)); }
        catch { if (request === generation.current) setError(t('readError')); }
      }
    } catch { if (mounted.current && request === generation.current) setError(t('loadError')); }
    finally { if (mounted.current && request === generation.current) setBusy(false); }
  }, [client, userId, t]);
  useEffect(() => {
    mounted.current = true;
    const reload = () => { if (document.visibilityState === 'visible') void refresh(); };
    const channel = client.channel('notification-list:' + userId)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: 'recipient_id=eq.' + userId }, reload)
      .subscribe(status => { if (status === 'SUBSCRIBED') reload(); if (mounted.current && ['CHANNEL_ERROR', 'TIMED_OUT'].includes(status)) setError(t('loadError')); });
    reload(); window.addEventListener('focus', reload); document.addEventListener('visibilitychange', reload);
    return () => { mounted.current = false; generation.current++; window.removeEventListener('focus', reload); document.removeEventListener('visibilitychange', reload); void client.removeChannel(channel); };
  }, [client, userId, refresh, t]);
  return <div className="flex flex-col gap-4">
    {error && <button role="alert" onClick={() => void refresh()} className="text-destructive text-left">{error} {t('retry')}</button>}
    {!items.length && !error && <p className="text-center text-muted-foreground py-10">{t('empty')}</p>}
    {items.map(item => <Link key={item.id} href={notificationTarget(item)} className={'flex gap-4 p-4 rounded-xl border hover:bg-muted ' + (item.is_read ? 'bg-card' : 'bg-muted/50')}>
      <p className="flex-1 min-w-0 break-words"><strong>{item.actor?.username || t('someone')}</strong>{' '}{t(notificationTextKey(item.type).split('.')[1])}</p>
      <time className="text-xs text-muted-foreground" dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString()}</time>
    </Link>)}
    {hasMore && <button disabled={busy} onClick={() => void refresh(true)} className="p-3 text-rose-500">{t(busy ? 'loading' : 'loadOlder')}</button>}
  </div>;
}
