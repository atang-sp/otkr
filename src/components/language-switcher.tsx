"use client";

import { useLocale } from "next-intl";
import { useRouter, usePathname } from "@/i18n/routing";
import { useTransition } from "react";
import { Globe } from "lucide-react";

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  const switchLocale = (newLocale: "en" | "zh" | "ja") => {
    startTransition(() => {
      // replace pathname while overriding the locale
      router.replace(pathname, { locale: newLocale });
    });
  };

  return (
    <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground py-2">
      <Globe className="w-3.5 h-3.5" />
      <button
        disabled={isPending}
        onClick={() => switchLocale("en")}
        className={`hover:text-foreground transition ${locale === "en" ? "text-rose-400 font-bold" : ""}`}
      >
        English
      </button>
      <span>•</span>
      <button
        disabled={isPending}
        onClick={() => switchLocale("zh")}
        className={`hover:text-foreground transition ${locale === "zh" ? "text-rose-400 font-bold" : ""}`}
      >
        简体中文
      </button>
      <span>•</span>
      <button
        disabled={isPending}
        onClick={() => switchLocale("ja")}
        className={`hover:text-foreground transition ${locale === "ja" ? "text-rose-400 font-bold" : ""}`}
      >
        日本語
      </button>
    </div>
  );
}
