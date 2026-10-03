"use client";
import { useInterfaceText, useInterfaceError } from "@/hooks/use-interface-text";


import { useState, useTransition } from "react";
import { requestPasswordReset } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ForgotPasswordForm() {
  const ui = useInterfaceText();

  const errorText = useInterfaceError();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await requestPasswordReset(formData);
      if (result.error) setError(result.error);
      else setSent(true);
    });
  }

  if (sent) {
    return (
      <p role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-4 text-sm leading-relaxed text-emerald-200">
        {ui("Parity.resetSent")}</p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="reset-email" className="text-stone-200">{ui("Auth.email")}</Label>
        <Input id="reset-email" name="email" type="email" autoComplete="email" required placeholder={ui("Auth.emailPlaceholder")} className="h-12 rounded-xl border-white/15 bg-white/5 px-4 text-stone-100 placeholder:text-stone-500" />
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{errorText(error)}</p>}
      <Button type="submit" disabled={isPending} className="h-12 w-full rounded-full bg-rose-400 font-bold text-[#240f19] hover:bg-rose-300">
        {ui(isPending ? 'Notifications.loading' : 'Parity.sendReset')}
      </Button>
    </form>
  );
}
