import { getTranslations } from 'next-intl/server';
import { createClient } from '@/lib/supabase/server';
import { loadNotificationPage, type NotificationItem } from '@otkr/api';
import { redirect } from 'next/navigation';
import { NotificationsInbox } from '@/components/notifications-inbox';

export default async function NotificationsPage() {
  const t = await getTranslations('Notifications');
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  let items: NotificationItem[] = [], hasMore = false, error = false;
  try { const page = await loadNotificationPage(client, user.id); items = page.items; hasMore = page.hasMore; }
  catch { error = true; }
  return <main className="w-full max-w-2xl mx-auto px-4 py-8 mb-20 sm:mb-0">
    <h1 className="text-2xl font-bold mb-6">{t('title')}</h1>
    <NotificationsInbox userId={user.id} initialItems={items} initialHasMore={hasMore} initialError={error} />
  </main>;
}
