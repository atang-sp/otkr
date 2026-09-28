"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/hooks/use-user";
import { BottleBuilder } from "@/components/bottles/BottleBuilder";
import { BottleFieldSchema } from "@/components/bottles/BottleRenderer";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function CreateBottleTemplatePage() {
  const router = useRouter();
  const { user, loading } = useUser({ redirectTo: "/login" });
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  if (loading || !user) {
    return <div className="container max-w-4xl py-8">Loading...</div>;
  }

  const handleSave = async (schema: BottleFieldSchema[]) => {
    if (!title) {
      alert("Please provide a title");
      return;
    }
    if (schema.length === 0) {
      alert("Please add at least one field");
      return;
    }

    setIsSaving(true);
    try {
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
      console.error(err);
      alert("Error creating template");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="container max-w-4xl py-8">
      <h1 className="text-3xl font-bold mb-8">Create Bottle Template</h1>
      
      <div className="bg-white dark:bg-zinc-950 p-6 rounded-xl border mb-8 space-y-4">
        <div>
          <Label className="text-lg">Template Title</Label>
          <Input 
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Anime Preferences"
            className="mt-1"
          />
        </div>
        <div>
          <Label className="text-lg">Description (Optional)</Label>
          <Input 
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe what this bottle is about..."
            className="mt-1"
          />
        </div>
        <div className="flex items-center gap-2">
          <input 
            type="checkbox" 
            id="isPublic"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="w-4 h-4"
          />
          <Label htmlFor="isPublic">Make this template public</Label>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-950 p-6 rounded-xl border">
        <h2 className="text-xl font-semibold mb-4">Fields</h2>
        <BottleBuilder onSave={handleSave} isSaving={isSaving} />
      </div>
    </div>
  );
}
