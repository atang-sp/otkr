"use client";

import { useLocale } from "next-intl";
import { useRouter, usePathname, routing } from "@/i18n/routing";
import { useTransition } from "react";
import { Globe } from "lucide-react";

type Locale = (typeof routing.locales)[number];

const languages: { code: Locale; label: string }[] = [
  { code: "en", label: "English" },
  { code: "zh", label: "简体中文" },
  { code: "ja", label: "日本語" },
  { code: "de", label: "Deutsch" },
  { code: "ru", label: "Русский" },
  { code: "es", label: "Español" },
  { code: "fr", label: "Français" },
];

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  const switchLocale = (newLocale: Locale) => {
    startTransition(() => {
      // replace pathname while overriding the locale
      router.replace(pathname, { locale: newLocale });
    });
  };

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-muted-foreground py-2">
      <Globe className="w-3.5 h-3.5 shrink-0" />
      {languages.map((lang, idx) => (
        <span key={lang.code} className="inline-flex items-center gap-2">
          {idx > 0 && <span className="opacity-40">•</span>}
          <button
            disabled={isPending}
            onClick={() => switchLocale(lang.code)}
            className={`hover:text-foreground transition ${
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
