"use client";
import { useInterfaceText, useInterfaceError } from "@/hooks/use-interface-text";


import { useRef, useState } from "react";
import { useRouter } from '@/i18n/routing';
import { validateTemplate } from '@otkr/api';
import { useUser } from "@/hooks/use-user";
import { BottleBuilder, BottleBuilderSection } from "@/components/bottles/BottleBuilder";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function CreateBottleTemplatePage() {
  const ui = useInterfaceText();
  const errorText = useInterfaceError();

  const router = useRouter();
  const { user, loading } = useUser({ redirectTo: "/login" });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);

  if (loading || !user) {
    return <div className="container max-w-4xl py-8">{ui("Notifications.loading")}</div>;
  }

  const handleSave = async (schema: BottleBuilderSection[]) => {
    if (saving.current) return;
    saving.current = true; setError('');
    setIsSaving(true);
    try {
      validateTemplate({ title, description, schema, isPublic });
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          schema,
          isPublic,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to create template");
      }

      const data = await res.json();
      router.push(`/bottles/${data.id}`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setIsSaving(false);
      saving.current = false;
    }
  };

  return (
    <div className="container max-w-4xl py-8">
      <h1 className="text-3xl font-bold mb-8">{ui("Mobile.p34")}</h1>
      {error && <p role="alert" className="text-destructive mb-4">{error}</p>}
      
      <div className="bg-white dark:bg-zinc-950 p-6 rounded-xl border mb-8 space-y-4">
        <div>
          <Label className="text-lg">{ui("Bottles.title")}</Label>
          <Input 
            data-testid="template-title"
            maxLength={100}
            disabled={isSaving}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={ui("Bottles.title")}
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-lg">{ui("Bottles.description")}</Label>
          <Input 
            maxLength={1000}
            disabled={isSaving}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={ui("Parity.descriptionPlaceholder")}
            className="mt-1"
          />
        </div>
        <div className="flex items-center gap-2">
          <input 
            type="checkbox" 
            disabled={isSaving}
            id="isPublic"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="w-4 h-4"
          />
          <Label htmlFor="isPublic">{ui("Bottles.publicTemplate")}</Label>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-950 p-6 rounded-xl border">
        <h2 className="text-xl font-semibold mb-4">{ui("Parity.sections")}</h2>
        <BottleBuilder onSave={handleSave} isSaving={isSaving} />
      </div>
    </div>
  );
}
