"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { BottleBuilder } from "./BottleBuilder";
import { BottleFieldSchema } from "./BottleRenderer";

interface Template {
  id: string;
  title: string;
  description: string;
  schema: BottleFieldSchema[];
  created_at: string;
}

interface TemplateManagerProps {
  templates: Template[];
}

export function TemplateManager({ templates }: TemplateManagerProps) {
  const router = useRouter();
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this template?")) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/templates/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to delete template");
      router.refresh();
    } catch (err) {
      console.error(err);
      alert("Error deleting template");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleUpdate = async (schema: BottleFieldSchema[]) => {
    if (!editingTemplate) return;
    setIsSaving(true);
    try {
      const res = await fetch(`/api/templates/${editingTemplate.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editingTemplate.title,
          description: editingTemplate.description,
          schema,
        }),
      });
      if (!res.ok) throw new Error("Failed to update template");
      setEditingTemplate(null);
      router.refresh();
    } catch (err) {
      console.error(err);
      alert("Error updating template");
    } finally {
      setIsSaving(false);
    }
  };

  if (editingTemplate) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Edit Template</h2>
          <Button variant="outline" onClick={() => setEditingTemplate(null)}>
            Cancel
          </Button>
        </div>
        <BottleBuilder
          initialSchema={editingTemplate.schema}
          onSave={handleUpdate}
          isSaving={isSaving}
        />
      </div>
    );
  }

  if (templates.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        You haven&apos;t created any templates yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {templates.map((tpl) => (
        <div key={tpl.id} className="p-4 rounded-xl border bg-card flex justify-between items-center">
          <div>
            <h3 className="font-bold text-lg">{tpl.title}</h3>
            {tpl.description && <p className="text-sm text-muted-foreground mt-1">{tpl.description}</p>}
            <p className="text-xs text-muted-foreground mt-2">
              {new Date(tpl.created_at).toLocaleDateString()} • {tpl.schema.length} fields
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditingTemplate(tpl)}>
              Edit
            </Button>
            <Button variant="destructive" size="sm" onClick={() => handleDelete(tpl.id)} disabled={isDeleting}>
              Delete
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
