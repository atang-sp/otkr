"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useUser } from "@/hooks/use-user";
import { BottleGrid } from "@/components/bottles/bottle-grid";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/client";

export default function FillBottlePage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading } = useUser({ redirectTo: "/login" });
  const [template, setTemplate] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [submittedAnswers, setSubmittedAnswers] = useState<Record<string, any> | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [submittedColor, setSubmittedColor] = useState<string>("#FF69B4");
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

  const handleSave = async (answers: Record<string, number>, color: string) => {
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
      setSubmittedColor(color);
    } catch (err) {
      console.error(err);
      alert("Error submitting bottle");
    }
  };

  if (isLoading) {
    return <div className="text-center py-20">Loading template...</div>;
  }

  if (!template) {
    return <div className="text-center py-20">Template not found.</div>;
  }

  // Ensure sections format is correct (for backward compatibility if old format is present)
  let sections = template.schema || [];
  if (sections.length > 0 && !sections[0].labels && sections[0].type === "tags") {
    // Attempt graceful degrade from the wrong BottleFieldSchema we had before
    sections = sections.map((sec: any) => ({
      section_name: sec.label,
      labels: sec.options || [],
    }));
  }

  if (submittedAnswers) {
    return (
      <div className="container max-w-4xl py-8 space-y-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-green-500 mb-2">Submitted Successfully!</h1>
          <p className="text-muted-foreground">Here is your result. You can download and share it.</p>
        </div>
        
        <BottleGrid
          title={template.title}
          description={template.description}
          sections={sections}
          initialAnswers={submittedAnswers}
          initialColor={submittedColor}
          isEditable={false}
          username={user.user_metadata?.username || user.email?.split("@")[0] || "Someone"}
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
    <div className="container py-8">
      <BottleGrid
        title={template.title}
        description={template.description}
        sections={sections}
        isEditable={true}
        onSave={handleSave}
      />
    </div>
  );
}
