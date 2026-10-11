"use client";
import Image, { type ImageProps } from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isSignedPostMedia, refreshPostMediaUrl } from '@otkr/api';
import { useInterfaceText } from '@/hooks/use-interface-text';

/** Avoid the public optimizer cache for protected media; reauthorize on expiry. */
export function PostImage(props: Omit<ImageProps, 'src'> & { src: string }) {
  return <AuthorizedImage key={props.src} {...props} />;
}
function AuthorizedImage({ src, alt, className, onContextMenu, onDragStart, ...props }: Omit<ImageProps, 'src'> & { src: string }) {
  const ui = useInterfaceText();
  const [url, setUrl] = useState(src);
  const [revision, setRevision] = useState(0);
  const [failed, setFailed] = useState(false);
  const retried = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const retry = async () => {
    try {
      const next = await refreshPostMediaUrl(createClient(), src);
      if (mounted.current) { setFailed(false); setUrl(next); setRevision(value => value + 1); }
    } catch { if (mounted.current) setFailed(true); }
  };
  if (failed) return <button onClick={() => { retried.current = false; void retry(); }} className="p-4 text-destructive">{ui('Mobile.p30')}</button>;
  return (
    <Image
      key={revision}
      {...props}
      alt={alt}
      src={url}
      draggable={false}
      data-protected-media=""
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(e);
      }}
      onDragStart={(e) => {
        e.preventDefault();
        onDragStart?.(e);
      }}
      className={["select-none pointer-events-auto [user-drag:none] [-webkit-user-drag:none] [-webkit-touch-callout:none]", className].filter(Boolean).join(" ")}
      unoptimized={isSignedPostMedia(url) || props.unoptimized}
      onError={() => {
        if (retried.current || !isSignedPostMedia(src)) { setFailed(true); return; }
        retried.current = true; void retry();
      }}
    />
  );
}
