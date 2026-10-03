"use client";
import { useInterfaceText } from '@/hooks/use-interface-text';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { markNotificationsRead } from '@otkr/api';
export function NotificationsRead({ userId, ids }: { userId: string; ids: string[] }) {
  const ui = useInterfaceText();
  const [error, setError] = useState(false);
  const [client] = useState(() => createClient());
  const snapshot = ids.join(',');
  useEffect(() => {
    let active = true;
    const mark = () => {
      if (!active || (document.visibilityState !== 'visible' || !document.hasFocus())) return;
      void markNotificationsRead(client, userId, snapshot.split(',').filter(Boolean)).then(() => { if (active) setError(false); }).catch(() => { if (active) setError(true); });
    };
    mark(); document.addEventListener('visibilitychange', mark); window.addEventListener('focus', mark);
    return () => { active = false; document.removeEventListener('visibilitychange', mark); window.removeEventListener('focus', mark); };
  }, [client, userId, snapshot]);
  return error ? <p role="alert" className="text-destructive">{ui("Notifications.readError")}</p> : null;
}
