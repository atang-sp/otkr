"use client";
import { useInterfaceError } from "@/hooks/use-interface-text";

import { useState, useSyncExternalStore, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login } from "@/app/auth/actions";
import { useTranslations } from "next-intl";

interface LoginFormProps {
  redirectUrl?: string;
  initialError?: string;
}

const subscribeToHydration = () => () => {};
const hydratedSnapshot = () => true;
const serverSnapshot = () => false;

export function LoginForm({ redirectUrl = "/", initialError }: LoginFormProps) {
  const t = useTranslations("Auth");
  const errorText = useInterfaceError();
  const [error, setError] = useState<string | null>(initialError || null);
  const [isPending, startTransition] = useTransition();
  const isHydrated = useSyncExternalStore(subscribeToHydration, hydratedSnapshot, serverSnapshot);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      const result = await login(formData);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form method="post" onSubmit={handleSubmit} className="space-y-5">
      <input type="hidden" name="redirect" value={redirectUrl} />

      <div className="space-y-1.5">
        <Label htmlFor="email" className="text-stone-200">{t("email")}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          className="h-12 rounded-xl border-white/15 bg-white/5 px-4 text-stone-100 placeholder:text-stone-500 focus-visible:border-rose-300 focus-visible:ring-rose-300/20"
          placeholder={t("emailPlaceholder")}
          required
          autoComplete="email"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password" className="text-stone-200">{t("password")}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          className="h-12 rounded-xl border-white/15 bg-white/5 px-4 text-stone-100 placeholder:text-stone-500 focus-visible:border-rose-300 focus-visible:ring-rose-300/20"
          placeholder="••••••••"
          required
          autoComplete="current-password"
        />
      </div>

      {error && (
        <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">
          {errorText(error)}
        </p>
      )}

      <Button
        type="submit"
        className="mt-2 h-12 w-full rounded-full bg-rose-400 text-[#240f19] font-bold hover:bg-rose-300"
        disabled={!isHydrated || isPending}
      >
        {isPending ? t("signingIn") : t("signInBtn")}
      </Button>
    </form>
  );
}
