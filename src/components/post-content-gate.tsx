"use client";
import { useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { contentDecision } from '@otkr/api';
import { useReaderPreferences } from './user-preferences';

type Content = { tags?: string[] | null; is_nsfw?: boolean };
export function PostContentGate({ post, children }: { post: Content & { trail_posts?: Content[] }; children: ReactNode }) {
  const t = useTranslations("Mobile");
  const { prefs, settings, loaded } = useReaderPreferences();
  const [revealed, setRevealed] = useState<string | null>(null);
  const decisions = [post, ...(post.trail_posts || [])].map(content => contentDecision(content, prefs, settings?.show_sensitive));
  const token = JSON.stringify([post, prefs, settings?.show_sensitive]);
  if (!loaded) return <p className="p-6 text-muted-foreground">{t("p57")}</p>;
  if (decisions.includes('hide')) return <p className="p-6 text-muted-foreground">{t("p56")}</p>;
  if (decisions.includes('blur') && revealed !== token) return <button onClick={() => setRevealed(token)} className="w-full p-12 bg-card border rounded-xl text-center">{t("p7")} · {t("p8")}</button>;
  return children;
}
