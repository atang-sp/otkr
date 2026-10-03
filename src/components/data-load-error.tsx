"use client";
import { useRouter } from "@/i18n/routing";
import { useTranslations } from "next-intl";
export function DataLoadError({ onRetry }: { onRetry?: () => void } = {}) {
  const router = useRouter(), t = useTranslations('Mobile');
  return <div role="alert" className="p-6 text-destructive">{t('p30')} <button onClick={onRetry ?? (() => router.refresh())} className="underline">{t('p29')}</button></div>;
}
