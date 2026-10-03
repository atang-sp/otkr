"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { loadPostPage, loadProfileActivityPage, type TimelineCursor } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import { SingleColumnFeed } from './single-column-feed';
import { MasonryFeed } from './masonry-feed';
import { useInterfaceText } from '@/hooks/use-interface-text';

type Scope = { kind: 'feed'; authorId?: string; authorIds?: string[]; following?: boolean } | { kind: 'likes' | 'reposts'; profileId: string };
type Page = { posts: PostWithAuthor[]; cursor: TimelineCursor | null; hasMore: boolean };
export function PostTimeline({ viewerId, scope, initialPage, initialTag = null, masonry = false }: { viewerId: string; scope: Scope; initialPage: Page; initialTag?: string | null; masonry?: boolean }) {
  const ui = useInterfaceText();
  const [client] = useState(() => createClient());
  const [page, setPage] = useState(initialPage);
  const [tag, setTag] = useState(initialTag);
  const snapshot = useRef(initialPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);
  const scopeKey = JSON.stringify(scope);
  const load = useCallback(async (older = false) => {
    const request = ++generation.current;
    setBusy(true);
    try {
      const currentScope = JSON.parse(scopeKey) as Scope;
      const before = older ? snapshot.current.cursor ?? undefined : undefined;
      const next = currentScope.kind === 'feed'
        ? await loadPostPage(client, { viewerId, ...currentScope, tag, before })
        : await loadProfileActivityPage(client, { viewerId, ...currentScope, before, tag });
      if (request !== generation.current) return;
      const posts = next.posts.map(post => ({ ...post, image_url: post.compressed_image_url || post.image_url }));
      snapshot.current = { ...next, posts: older ? [...snapshot.current.posts, ...posts.filter(post => !snapshot.current.posts.some(old => old.id === post.id))] : posts };
      setPage(snapshot.current); setError('');
    } catch { if (request === generation.current) setError(ui('Feed.loadError')); }
    finally { if (request === generation.current) setBusy(false); }
  }, [client, viewerId, scopeKey, tag, ui]);
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') void load(); };
    void Promise.resolve().then(refresh); window.addEventListener('focus', refresh);
    return () => { generation.current++; window.removeEventListener('focus', refresh); };
  }, [load]);
  const Feed = masonry ? MasonryFeed : SingleColumnFeed;
  return <div>
    {error && <button role="alert" className="p-4 text-destructive" onClick={() => void load()}>{error}</button>}
    <Feed key={tag || ''} initialPosts={page.posts.map(post => ({ ...post, image_url: post.compressed_image_url || post.image_url }))} currentUserId={viewerId}
      initialLikedPostIds={page.posts.filter(post => post.initial_liked).map(post => post.id)}
      initialRepostedPostIds={page.posts.filter(post => post.initial_reposted).map(post => post.id)}
      initialActiveTag={tag} onTagChange={setTag} />
    {page.hasMore && <button disabled={busy} onClick={() => void load(true)} className="w-full p-4 text-rose-500">{ui(busy ? 'Notifications.loading' : 'Feed.loadMore')}</button>}
  </div>;
}
