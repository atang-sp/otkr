"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";
import { translate, type Locale } from "@otkr/i18n";
import { bottleSections } from "@otkr/api";
import type { Database } from "@otkr/types";
import { Button } from "@/components/ui/button";
import { BottleBuilder, type BottleBuilderSection } from "./BottleBuilder";
type Template = Database['public']['Tables']['bottle_templates']['Row'];

export function TemplateManager({ templates }: { templates: Template[] }) {
  const router = useRouter();
  const locale = useLocale() as Locale;
  const t = (key: string) => translate(locale, key);
  const [editing, setEditing] = useState<Template | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const remove = async (id: string) => {
    if (busy || !confirm(t('Bottles.archiveConfirm'))) return;
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/templates/' + id, { method: 'DELETE' });
      if (!res.ok) throw new Error('Archive failed');
      router.refresh();
    } catch { setError(t('Bottles.failure')); }
    finally { setBusy(false); }
  };
  const save = async (schema?: BottleBuilderSection[]) => {
    if (!editing || busy) return;
    setBusy(true); setError('');
    try {
      const res = await fetch('/api/templates/' + editing.id, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: editing.title, description: editing.description, isPublic: editing.is_public, schema: editing.usage_count > 0 ? editing.schema : schema ?? editing.schema }),
      });
      if (!res.ok) throw new Error('Save failed');
      setEditing(null); router.refresh();
    } catch { setError(t('Bottles.failure')); }
    finally { setBusy(false); }
  };
  if (editing) return <div className="space-y-6">
    <div className="flex justify-between items-center"><h2 className="text-xl font-bold">{t('Mobile.p39')}</h2><Button variant="outline" disabled={busy} onClick={() => { setEditing(null); setError(''); }}>{t('Cancel')}</Button></div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    <label className="block space-y-2">{t('Bottles.title')}<input className="w-full border rounded-lg p-3" value={editing.title} maxLength={100} disabled={busy} onChange={event => setEditing({ ...editing, title: event.target.value })} /></label>
    <label className="block space-y-2">{t('Bottles.description')}<textarea className="w-full border rounded-lg p-3" value={editing.description || ''} maxLength={1000} disabled={busy} onChange={event => setEditing({ ...editing, description: event.target.value })} /></label>
    <label className="flex gap-2 items-center"><input type="checkbox" checked={editing.is_public} disabled={busy} onChange={event => setEditing({ ...editing, is_public: event.target.checked })} />{t('Bottles.publicTemplate')}</label>
    {editing.usage_count > 0 ? <><p className="text-muted-foreground">{t('Bottles.usedSchema')}</p><Button disabled={busy} onClick={() => void save()}>{t('Profile.saveChanges')}</Button></> : <BottleBuilder key={editing.id} initialSchema={bottleSections(editing.schema).map((section,index) => ({ ...section, id: 'section-' + index }))} onSave={save} isSaving={busy} />}
  </div>;
  return <div className="space-y-4">
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {templates.map(template => <div key={template.id} className="p-4 rounded-xl border bg-card flex flex-wrap gap-4 justify-between items-center">
      <div><h3 className="font-bold text-lg">{template.title}</h3>{template.description && <p className="text-sm text-muted-foreground mt-1">{template.description}</p>}<p className="text-xs text-muted-foreground mt-2">{new Date(template.created_at).toLocaleDateString(locale)}</p></div>
      <div className="flex gap-2"><Button variant="outline" size="sm" disabled={busy} onClick={() => { setEditing(template); setError(''); }}>{t('Edit')}</Button><Button variant="destructive" size="sm" disabled={busy} onClick={() => void remove(template.id)}>{t('Delete')}</Button></div>
    </div>)}
  </div>;
}
