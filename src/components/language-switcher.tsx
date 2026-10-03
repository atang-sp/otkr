"use client";

import { languages } from "@otkr/i18n";
import { useReaderPreferences } from "./user-preferences";
import { useLocale, useTranslations } from "next-intl";
import { useRouter, usePathname, routing } from "@/i18n/routing";
import { useTransition, useState } from "react";
import { createClient } from '@/lib/supabase/client';
import { Globe, Check } from "lucide-react";

type Locale = (typeof routing.locales)[number];

export { languages };

interface LanguageSwitcherProps {
  variant?: "inline" | "grid";
  className?: string;
}

export function LanguageSwitcher({
  variant = "inline",
  className = "",
}: LanguageSwitcherProps) {
  const locale = useLocale();
  const t = useTranslations('Settings');
  const [error, setError] = useState('');
  const { update } = useReaderPreferences();
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  const switchLocale = (newLocale: Locale) => {
    if (newLocale === locale) return;
    startTransition(async () => {
      setError('');
      try {
        const { data: { user }, error: authError } = await createClient().auth.getUser();
        if (authError) throw authError;
        if (user) await update({ locale: newLocale });
        router.replace(pathname, { locale: newLocale });
      } catch { setError(t('languageSaveError')); }
    });
  };

  if (variant === "grid") {
    return (
      <div className={className}>
      {error && <p role="alert" className="text-destructive mb-2">{error}</p>}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
        {languages.map((lang) => {
          const isActive = locale === lang.code;
          return (
            <button
              key={lang.code}
              type="button"
              disabled={isPending}
              onClick={() => switchLocale(lang.code)}
              className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl border text-sm font-medium transition cursor-pointer ${
                isActive
                  ? "bg-rose-500/10 border-rose-500 text-rose-500 font-semibold shadow-sm"
                  : "border-border/60 bg-muted/30 hover:bg-muted/70 text-foreground"
              } ${isPending ? "opacity-70 cursor-not-allowed" : ""}`}
            >
              <span>{lang.label}</span>
              {isActive && <Check className="w-4 h-4 text-rose-500 shrink-0" />}
            </button>
          );
        })}
      </div>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground py-2 ${className}`}
    >
      <Globe className="w-3.5 h-3.5 shrink-0" />
      {error && <span role="alert" className="text-destructive">{error}</span>}
      {languages.map((lang, idx) => (
        <span key={lang.code} className="inline-flex items-center gap-2">
          {idx > 0 && <span className="opacity-40">•</span>}
          <button
            type="button"
            disabled={isPending}
            onClick={() => switchLocale(lang.code)}
            className={`hover:text-foreground transition cursor-pointer ${
              locale === lang.code ? "text-rose-400 font-bold" : ""
            }`}
          >
            {lang.label}
          </button>
        </span>
      ))}
    </div>
  );
}
