"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateSettings } from "./actions";

export function SettingsForm({ initialMutedTags, initialBlurredTags }: { initialMutedTags: string[], initialBlurredTags: string[] }) {
  const t = useTranslations("Settings");
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError("");
    setMessage("");
    const formData = new FormData(e.currentTarget);

    startTransition(async () => {
      try {
        const result = await updateSettings(formData);
        if (result?.error) {
          setError(result.error);
        } else {
          setMessage("Settings saved successfully.");
        }
      } catch {
        setError("Failed to save settings. Please try again.");
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <div className="grid gap-3">
        <div>
          <Label htmlFor="muted_tags" className="text-base font-semibold text-rose-500">{t("mutedTags")}</Label>
          <p className="text-sm text-muted-foreground mb-3">
            Posts containing these tags will be <b>completely removed</b> from your feeds and searches.
          </p>
        </div>
        <Input
          id="muted_tags"
          name="muted_tags"
          defaultValue={initialMutedTags.join(", ")}
          maxLength={200}
          placeholder={t("mutedTagsPlaceholder")}
        />
      </div>

      <div className="grid gap-3 pt-4 border-t border-border/50">
        <div>
          <Label htmlFor="blurred_tags" className="text-base font-semibold text-amber-500">Blurred Tags (Content Warning)</Label>
          <p className="text-sm text-muted-foreground mb-3">
            Posts containing these tags will be <b>blurred with a warning</b> in your feeds, requiring a click to reveal.
          </p>
        </div>
        <Input
          id="blurred_tags"
          name="blurred_tags"
          defaultValue={initialBlurredTags.join(", ")}
          maxLength={200}
          placeholder={t("blurredTagsPlaceholder")}
        />
      </div>
      
      {error && <p className="text-sm text-destructive font-medium">{error}</p>}
      {message && <p className="text-sm text-green-500 font-medium">{message}</p>}
      
      <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
        {isPending ? "Saving..." : "Save Preferences"}
      </Button>
    </form>
  );
}
