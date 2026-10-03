"use client";
import { useEffect, useState, useTransition } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from './ui/dialog';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { createReblog } from '@/app/actions/reblog';
import { toggleRepost } from '@/app/actions/repost';
import { createClient } from '@/lib/supabase/client';
import { presentPosts, validatePostInput, type Visibility } from '@otkr/api';
import type { PostWithAuthor } from '@otkr/types';
import { useInterfaceText } from '@/hooks/use-interface-text';
import { useReaderPreferences } from './user-preferences';
import { PostContentGate } from './post-content-gate';
import { PostImage } from './post-image';
import { MarkdownContent } from './markdown-content';
import { Loader2 } from 'lucide-react';

interface Props {
  post: PostWithAuthor; open: boolean; onOpenChange: (open: boolean) => void;
  onQuickRepostSuccess: (reposted: boolean) => void; isReposted: boolean;
}
export function ReblogDialog(props: Props) {
  return <Dialog open={props.open} onOpenChange={props.onOpenChange}>
    <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
      {props.open && <ReblogComposer key={props.post.id} {...props} />}
    </DialogContent>
  </Dialog>;
}
function ReblogComposer({ post, onOpenChange, onQuickRepostSuccess, isReposted }: Props) {
  const ui = useInterfaceText();
  const { settings } = useReaderPreferences();
  const [caption, setCaption] = useState('');
  const [tags, setTags] = useState('');
  const [chosenVisibility, setVisibility] = useState<Visibility | null>(null);
  const visibility = chosenVisibility || settings?.default_post_visibility || 'public';
  const [nsfw, setNsfw] = useState(false);
  const [source, setSource] = useState<PostWithAuthor | null>(null);
  const [premium, setPremium] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    let active = true;
    const client = createClient();
    void (async () => {
      const auth = await client.auth.getUser();
      if (auth.error || !auth.data.user) throw new Error();
      const [original, profile] = await Promise.all([
        client.from('posts').select('*,profiles:author_id(username,avatar_url),answered_asks(id,content,is_anonymous,asker_id)').eq('id', post.id).single(),
        client.from('profiles').select('is_premium').eq('id', auth.data.user.id).single(),
      ]);
      if (original.error || profile.error || !original.data) throw new Error();
      const [presented] = await presentPosts(client, [original.data], auth.data.user.id);
      if (presented.source_unavailable) throw new Error();
      if (active) { setSource(presented); setPremium(profile.data.is_premium); setError(''); }
    })().catch(() => { if (active) setError(ui('Parity.sourceUnavailable')); });
    return () => { active = false; };
  }, [post.id, attempt, ui]);
  const publish = () => {
    if (!source || pending) return;
    startTransition(async () => {
      try {
        const input = validatePostInput({ caption, tags, visibility, is_nsfw: nsfw }, { hasImage: !!source.image_url, isPremium: premium });
        const result = await createReblog(post.id, input.caption || '', input.tags, input.visibility, input.is_nsfw);
        if ('error' in result) throw new Error(result.error);
        onOpenChange(false);
      } catch { setError(ui('Mobile.p31')); }
    });
  };
  const quick = () => {
    if (!source || pending) return;
    startTransition(async () => {
      try {
        const result = await toggleRepost(post.id);
        if (!result.success) throw new Error();
        onQuickRepostSuccess(result.reposted); onOpenChange(false);
      } catch { setError(ui('Mobile.p31')); }
    });
  };
  return <>
    <DialogHeader><DialogTitle>{ui('Post.reblog')}</DialogTitle></DialogHeader>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {!source ? <Button disabled={!error} onClick={() => { setError(''); setAttempt(value => value + 1); }}>{ui(error ? 'Mobile.retry' : 'Notifications.loading')}</Button> : <div className="space-y-4 py-4">
      <PostContentGate post={source}><div className="rounded-xl border p-3 space-y-2">
        <p className="text-xs text-muted-foreground">{ui('Parity.sourcePost')} · @{source.profiles?.username}</p>
        {source.title && <p className="font-bold">{source.title}</p>}
        {source.caption && <MarkdownContent content={source.caption} />}
        {source.image_url && <PostImage src={source.compressed_image_url || source.image_url} alt="" width={source.width || 300} height={source.height || 300} className="w-full max-h-64 object-contain" />}
      </div></PostContentGate>
      <textarea placeholder={ui('Post.reblogWithComment')} value={caption} disabled={pending} maxLength={premium ? 50000 : 10000} onChange={event => setCaption(event.target.value)} className="w-full min-h-28 rounded-md border p-3" />
      <label className="block">{ui('Upload.tags')}<Input placeholder={ui('Upload.addTagsPlaceholder')} value={tags} disabled={pending} onChange={event => setTags(event.target.value)} /></label>
      <label className="block">{ui('Upload.postVisibility')}<select value={visibility} disabled={pending} onChange={event => setVisibility(event.target.value as Visibility)} className="block w-full rounded border p-2">
        {(['public','followers_only','mutuals_only','private'] as const).map((value, index) => <option key={value} value={value}>{ui(['Mobile.p4','Profile.followers','Mobile.p6','Mobile.p5'][index])}</option>)}
      </select></label>
      <label className="flex gap-2"><input type="checkbox" checked={nsfw} disabled={pending} onChange={event => setNsfw(event.target.checked)} />{ui('Mobile.p19')}</label>
    </div>}
    <DialogFooter>
      <Button variant="outline" onClick={quick} disabled={pending || !source}>{ui(isReposted ? 'Parity.undoRepost' : 'Parity.quickRepost')}</Button>
      <Button onClick={publish} disabled={pending || !source || (!caption.trim() && !source.image_url)}>{pending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{ui('Post.publishReblog')}</Button>
    </DialogFooter>
  </>;
}
