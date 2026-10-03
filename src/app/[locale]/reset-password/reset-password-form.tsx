"use client";
import { useInterfaceText, useInterfaceError } from "@/hooks/use-interface-text";


import { useState, useTransition } from "react";
import { updatePassword } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ResetPasswordForm() {
  const ui = useInterfaceText();

  const errorText = useInterfaceError();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await updatePassword(formData);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="new-password" className="text-stone-200">{ui("Auth.password")}</Label>
        <Input id="new-password" name="password" type="password" autoComplete="new-password" minLength={8} required className="h-12 rounded-xl border-white/15 bg-white/5 px-4 text-stone-100" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="confirm-password" className="text-stone-200">{ui("Mobile.confirmPassword")}</Label>
        <Input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" minLength={8} required className="h-12 rounded-xl border-white/15 bg-white/5 px-4 text-stone-100" />
      </div>
      {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200">{errorText(error)}</p>}
      <Button type="submit" disabled={isPending} className="h-12 w-full rounded-full bg-rose-400 font-bold text-[#240f19] hover:bg-rose-300">
        {ui(isPending ? 'Parity.updating' : 'Parity.savePassword')}
      </Button>
    </form>
  );
}
