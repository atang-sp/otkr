"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { isLocale, translate, type Locale } from '@otkr/i18n';

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const [locale, setLocale] = useState<Locale>('en');
  useEffect(() => {
    const candidate = window.location.pathname.split('/')[1];
    if (isLocale(candidate)) queueMicrotask(() => setLocale(candidate));
  }, []);
  const ui = (key: string) => translate(locale, key);

  return (
    <html lang={locale} className="dark">
      <body className="flex items-center justify-center min-h-screen bg-neutral-950 text-white font-sans p-4">
        <div className="flex flex-col items-center text-center max-w-lg w-full p-6 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mb-4 text-xl font-bold">
            !
          </div>
          <h2 className="text-xl font-bold mb-2">{ui('Parity.errorTitle')}</h2>
          <p className="text-sm text-neutral-400 mb-4">
            {ui('Parity.errorDesc')}
          </p>

          {error && (
            <div className="w-full my-3 p-3.5 rounded-xl bg-black/60 border border-rose-500/20 text-left overflow-x-auto">
              <p className="text-xs font-mono font-semibold text-rose-400 break-words mb-1">
                {ui('Parity.errorTitle')}
              </p>
              {error.digest && (
                <p className="text-[11px] font-mono text-stone-500">
                  Digest: {error.digest}
                </p>
              )}
            </div>
          )}

          <div className="flex items-center gap-3 mt-4">
            <button
              type="button"
              onClick={() => retry()}
              className="px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium transition cursor-pointer shadow-sm"
            >
              {ui('Mobile.retry')}
            </button>
            <Link
              href={`/${locale}`}
              className="px-5 py-2.5 rounded-full bg-neutral-800 hover:bg-neutral-700 text-stone-200 text-sm font-medium transition cursor-pointer border border-neutral-700"
            >
              {ui('Parity.home')}
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
