"use client";
import { Link } from "@/i18n/routing";
import { Bell, MessageCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { unreadCounts } from "@otkr/api";

function UnreadNav({ kind, isMobile }: { kind: 'notifications' | 'messages'; isMobile?: boolean }) {
  const [counts, setCounts] = useState({ notifications: 0, messages: 0 });
  const [unavailable, setUnavailable] = useState(false);
  const [supabase] = useState(() => createClient());
  const t = useTranslations("Sidebar");
  useEffect(() => {
    let active = true, generation = 0, identity: string | null = null;
    const refresh = async () => {
      const request = ++generation;
      const { data: { user }, error } = await supabase.auth.getUser();
      if (!active || request !== generation) return;
      if (!user) { identity = null; setCounts({ notifications: 0, messages: 0 }); setUnavailable(!!error); return; }
      if (identity !== user.id) { identity = user.id; setCounts({ notifications: 0, messages: 0 }); }
      try {
        const next = await unreadCounts(supabase, user.id);
        if (active && request === generation) { setCounts(next); setUnavailable(false); }
      } catch { if (active && request === generation) setUnavailable(true); }
    };
    const channel = supabase.channel('account-unread-' + kind + '-' + (isMobile ? 'mobile' : 'desktop'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications' }, () => { void refresh(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => { void refresh(); })
      .subscribe(status => { if (status === 'SUBSCRIBED') void refresh(); });
    const onFocus = () => { if (document.visibilityState === 'visible') void refresh(); };
    const { data: auth } = supabase.auth.onAuthStateChange(() => { setTimeout(() => { if (active) void refresh(); }, 0); });
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    void refresh();
    return () => { active = false; generation++; auth.subscription.unsubscribe(); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); void supabase.removeChannel(channel); };
  }, [supabase, kind, isMobile]);
  const count = counts[kind], Icon = kind === 'notifications' ? Bell : MessageCircle;
  const label = t(kind), status = unavailable ? t('unreadUnavailable') : t('unreadCount', { count });
  return <Link href={'/' + kind} aria-label={label + ' · ' + status} title={label + ' · ' + status}
    className={isMobile ? 'p-3 text-foreground relative' : 'inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full'}>
    <div className="relative">
      <Icon className={isMobile ? 'w-5 h-5' : 'w-6 h-6'} />
      {count > 0 && <span className="absolute -top-2 -right-2 min-w-4 px-1 rounded-full bg-rose-500 text-white text-[10px] text-center">{count > 99 ? '99+' : count}</span>}
    </div>
    {!isMobile && <span className="text-xl hidden xl:inline">{label}</span>}
  </Link>;
}
export function NotificationNav(props: { isMobile?: boolean }) { return <UnreadNav {...props} kind="notifications" />; }
export function MessageNav(props: { isMobile?: boolean }) { return <UnreadNav {...props} kind="messages" />; }
