"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Global application error:", error);
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="flex items-center justify-center min-h-screen bg-neutral-950 text-white font-sans p-4">
        <div className="flex flex-col items-center text-center max-w-md p-6 bg-neutral-900 border border-neutral-800 rounded-2xl shadow-xl">
          <div className="w-12 h-12 rounded-full bg-rose-500/10 text-rose-500 flex items-center justify-center mb-4 text-xl font-bold">
            !
          </div>
          <h2 className="text-xl font-bold mb-2">Something went wrong</h2>
          <p className="text-sm text-neutral-400 mb-6">
            A critical error occurred while loading the application. Please reload to try again.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-sm font-medium transition cursor-pointer"
          >
            Reload application
          </button>
        </div>
      </body>
    </html>
  );
}
