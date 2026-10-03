"use client";
import { useInterfaceText, useInterfaceError } from "@/hooks/use-interface-text";


import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateSettings } from "./actions";

export function SettingsForm({ initialMutedTags, initialBlurredTags }: { initialMutedTags: string[], initialBlurredTags: string[] }) {
  const ui = useInterfaceText();
  const errorText = useInterfaceError();
  const busy = useRef(false);

  const t = useTranslations("Settings");
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setError("");
    setMessage("");
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      try {
        const result = await updateSettings(formData);
        if (result?.error) {
          setError(errorText(result.error));
        } else {
          setMessage(t("saved"));
        }
      } catch (cause) { setError(errorText(cause)); }
      finally { busy.current = false; }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="grid gap-3">
        <div>
          <Label htmlFor="muted_tags" className="text-base font-semibold text-rose-500">{t("mutedTags")}</Label>
          <p className="text-sm text-muted-foreground mb-3">
            {t("mutedTagsHint")}
          </p>
        </div>
        <Input
          id="muted_tags"
          name="muted_tags"
          defaultValue={initialMutedTags.join(", ")}
          maxLength={12798}
          placeholder={t("mutedTagsPlaceholder")}
        />
      </div>

      <div className="grid gap-3 pt-4 border-t border-border/50">
        <div>
          <Label htmlFor="blurred_tags" className="text-base font-semibold text-amber-500">{ui("Settings.blurredTags")}</Label>
          <p className="text-sm text-muted-foreground mb-3">
            {t("blurredTagsHint")}
          </p>
        </div>
        <Input
          id="blurred_tags"
          name="blurred_tags"
          defaultValue={initialBlurredTags.join(", ")}
          maxLength={12798}
          placeholder={t("blurredTagsPlaceholder")}
        />
      </div>
      
      {error && <p role="alert" className="text-sm text-destructive font-medium">{error}</p>}
      {message && <p className="text-sm text-green-500 font-medium">{message}</p>}
      
      <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
        {t(isPending ? "saving" : "saveSettings")}
      </Button>
    </form>
  );
}
