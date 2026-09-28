"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useUser } from "@/hooks/use-user";
import { BottleRenderer } from "@/components/bottles/BottleRenderer";

import { BottleResultCard } from "@/components/bottles/BottleResultCard";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/client";

export default function FillBottlePage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading } = useUser({ redirectTo: "/login" });
  const [template, setTemplate] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, any> | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const id = params.id as string;

  useEffect(() => {
    async function loadTemplate() {
      try {
        const res = await fetch(`/api/templates/${id}`);
        if (!res.ok) throw new Error("Template not found");
        const data = await res.json();
        setTemplate(data);
      } catch (err) {
        console.error(err);
      } finally {
        setIsLoading(false);
      }
    }
    loadTemplate();
  }, [id]);

  if (loading || !user) {
    return <div className="text-center py-20">Loading...</div>;
  }

  const handleSubmit = async (answers: Record<string, any>) => {
    setIsSubmitting(true);
    try {
      const res = await fetch("/api/bottles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateId: id,
          answers,
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to submit");
      }

            const supabase = createClient();
      const { data: invites } = await supabase
        .from("invites")
        .select("code")
        .eq("created_by", user.id)
        .is("used_by", null)
        .limit(1);
      
      if (invites && invites.length > 0) {
        setInviteCode(invites[0].code);
      } else {
        // Generate a new one if none available
        const { data: newCode } = await supabase.rpc("create_invite_code");
        if (newCode) setInviteCode(newCode);
      }
      setSubmittedAnswers(answers);
    } catch (err) {
      console.error(err);
      alert("Error submitting bottle");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <div className="text-center py-20">Loading template...</div>;
  }

  if (!template) {
    return <div className="text-center py-20">Template not found.</div>;
  }

  if (submittedAnswers) {
    return (
      <div className="container max-w-4xl py-8 space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-green-500 mb-2">Submitted Successfully!</h1>
          <p className="text-muted-foreground">Here is your result card. You can download and share it.</p>
        </div>
        
        <BottleResultCard
          title={template.title}
          schema={template.schema}
          answers={submittedAnswers}
          username={user.user_metadata?.username || user.email?.split("@")[0] || "Someone"}
          inviteCode={inviteCode}
        />

        <div className="text-center pt-8">
          <Link href="/profile/me">
            <Button variant="outline">View My Profile</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container max-w-4xl py-8">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-bold">{template.title}</h1>
        {template.description && (
          <p className="text-zinc-500 mt-2">{template.description}</p>
        )}
      </div>

      <BottleRenderer
        schema={template.schema}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
      />
    </div>
  );
}
