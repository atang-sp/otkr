import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getTranslations } from 'next-intl/server';
import { loadConversationPage, type ConversationSummary } from '@otkr/api';
import { ConversationInbox } from '@/components/conversation-inbox';

export const dynamic = 'force-dynamic';
export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const t = await getTranslations('Chat');
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login?redirect=/messages');
  let items: ConversationSummary[] = [], hasMore = false, error = false;
  try { const page = await loadConversationPage(client); items = page.items; hasMore = page.hasMore; }
  catch { error = true; }
  return <main className="max-w-2xl mx-auto w-full p-4 md:p-6">
    <h1 className="text-2xl font-bold mb-6">{t('messagesTitle')}</h1>
    <ConversationInbox initialItems={items} initialHasMore={hasMore} initialError={error} startError={(await searchParams).error === 'unavailable'} />
  </main>;
}
