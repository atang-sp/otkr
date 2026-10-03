"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import type { Database } from "@otkr/types";
import { useUser } from "@/hooks/use-user";
import { BottleGrid } from "@/components/bottles/bottle-grid";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";
import { bottleSections, bottleAnswers } from "@otkr/api";
import { createClient } from "@/lib/supabase/client";

export default function FillBottlePage() {
  const ui = useInterfaceText();
  const params = useParams();
  const { user, loading } = useUser({ redirectTo: "/login" });
  if (loading || !user) return <div className="text-center py-20">{ui('Notifications.loading')}</div>;
  return <FillBottleEditor key={String(params.id) + ':' + user.id} id={String(params.id)} user={user} />;
}
function FillBottleEditor({ id, user }: { id: string; user: User }) {
  const ui = useInterfaceText();
  const [template, setTemplate] = useState<Database['public']['Tables']['bottle_templates']['Row'] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, number> | null>(null);
  const [initialAnswers, setInitialAnswers] = useState<Record<string, number>>({});
  const [initialColor, setInitialColor] = useState('#FF69B4');
  const [submittedColor, setSubmittedColor] = useState('#FF69B4');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    async function loadTemplate() {
      try {
        const res = await fetch(`/api/templates/${id}`);
        if (!res.ok) throw new Error("Template not found");
        const data = await res.json();
        if (user) {
          const { data: saved, error } = await createClient().from('user_bottles').select('*').eq('template_id', id).eq('user_id', user.id).maybeSingle();
          if (error) throw error;
          if (!active) return;
          setInitialAnswers(bottleAnswers(saved?.answers, data.schema)); setInitialColor(saved?.color_hex || '#FF69B4');
        }
        if (active) setTemplate(data);
      } catch {
        if (active) setError("Mobile.p30");
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void loadTemplate();
    return () => { active = false; };
  }, [id, user, attempt]);


  const handleSave = async (answers: Record<string, number>, color: string) => {
    setError('');
    try {
      const res = await fetch("/api/bottles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: id,
          answers,
          color, // Assuming the API accepts color
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to submit");
      }

      setSubmittedAnswers(answers);
      setSubmittedColor(color);
    } catch {
      setError("Bottle.save_failed");
    }
  };

  if (isLoading) {
    return <div className="text-center py-20">{ui("Notifications.loading")}</div>;
  }

  if (!template) {
    return <div role="alert" className="text-center py-20"><p>{ui(error || "Parity.unavailable")}</p><Button onClick={() => { setIsLoading(true); setError(''); setAttempt(value => value + 1); }}>{ui("Mobile.retry")}</Button></div>;
  }

  const sections = bottleSections(template.schema);
  if (submittedAnswers) {
    return (
      <div className="container max-w-4xl py-8 space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-green-500 mb-2">{ui("Settings.saved")}</h1>
          <p className="text-muted-foreground">{ui("Parity.bottleUpdated")}</p>
        </div>
        
        <BottleGrid
          title={template.creator_id ? template.title : ui(template.title)}
          description={template.creator_id ? template.description || undefined : template.description ? ui(template.description) : undefined}
          sections={sections}
          localizeLabels={!template.creator_id}
          initialAnswers={submittedAnswers}
          initialColor={submittedColor}
          isEditable={false}
          username={user.user_metadata?.username || user.email?.split("@")[0] || "Someone"}
        />

        <div className="text-center pt-8">
          <Link href="/profile/me">
            <Button variant="outline">{ui("Sidebar.profile")}</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container py-8">
      {error && <p role="alert" className="text-destructive">{ui(error)}</p>}
      <BottleGrid
        key={id + JSON.stringify(initialAnswers)}
        title={template.creator_id ? template.title : ui(template.title)}
        description={template.creator_id ? template.description || undefined : template.description ? ui(template.description) : undefined}
        sections={sections}
          localizeLabels={!template.creator_id}
        initialAnswers={initialAnswers}
        initialColor={initialColor}
        isEditable={true}
        onSave={handleSave}
      />
    </div>
  );
}
