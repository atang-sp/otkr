"use client";

import { Link } from "@/i18n/routing";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

export function NotificationNav({ isMobile }: { isMobile?: boolean }) {
  const [unreadCount, setUnreadCount] = useState(0);
  const supabase = createClient();
  const t = useTranslations("Sidebar");

  useEffect(() => {
    let userId: string | undefined;

    const fetchUnread = async () => {
      if (!userId) {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) return;
        userId = user.id;
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { count } = await (supabase as any)
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('recipient_id', userId)
        .eq('is_read', false);
      if (count !== null) setUnreadCount(count);
    };

    fetchUnread();

    const channel = supabase
      .channel(`notifications-changes-${Math.random().toString(36).substring(7)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notifications',
        },
        () => {
          fetchUnread();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  if (isMobile) {
    return (
      <Link href="/notifications" aria-label={t("ariaNotifications")} className="p-3 text-foreground relative">
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-3 right-3 w-2 h-2 bg-rose-500 rounded-full border border-background"></span>
        )}
      </Link>
    );
  }

  return (
    <Link href="/notifications" className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full">
      <div className="relative">
        <Bell className="w-6 h-6" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-rose-500 border-2 border-background rounded-full"></span>
        )}
      </div>
      <span className="text-xl hidden xl:inline">{t("notifications")}</span>
    </Link>
  );
}
