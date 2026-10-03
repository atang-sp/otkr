"use client";

import { AlertCircle, RotateCcw, Home } from "lucide-react";
import { useParams } from "next/navigation";
import { Link } from "@/i18n/routing";
import { isLocale, translate } from '@otkr/i18n';

export default function LocaleError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const params = useParams();
  const candidate = params?.locale;
  const locale = isLocale(candidate) ? candidate : 'en';
  const ui = (key: string) => translate(locale, key);

  return (
    <div role="alert" className="flex flex-col items-center justify-center min-h-[60vh] px-4 py-12 text-center max-w-lg mx-auto">
      <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mb-4">
        <AlertCircle className="w-6 h-6" />
      </div>
      <h2 className="text-xl font-bold text-foreground mb-2">
        {ui('Parity.errorTitle')}
      </h2>
      <p className="text-sm text-muted-foreground mb-4">
        {ui('Parity.errorDesc')}
      </p>

      {error && (
        <div className="w-full my-3 p-3.5 rounded-xl bg-muted/40 border border-rose-500/20 text-left overflow-x-auto">
          <p className="text-xs font-mono font-semibold text-rose-400 break-words mb-1">
            {ui('Parity.errorTitle')}
          </p>
          {error.digest && (
            <p className="text-[11px] font-mono text-muted-foreground">
              Digest: {error.digest}
            </p>
          )}
        </div>
      )}

      <div className="flex items-center gap-3 mt-4">
        <button
          type="button"
          onClick={() => retry()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium transition-colors shadow-sm cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>{ui('Mobile.retry')}</span>
        </button>
        <Link
          href="/"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-muted hover:bg-muted/80 text-foreground text-sm font-medium transition-colors border border-border/60 cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>{ui('Parity.home')}</span>
        </Link>
      </div>
    </div>
  );
}
