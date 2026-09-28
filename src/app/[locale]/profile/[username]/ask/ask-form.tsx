"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/client";

interface AskFormProps {
  recipientId: string;
  allowAnonymous: boolean;
  username: string;
  isLoggedIn: boolean;
}

export function AskForm({ recipientId, allowAnonymous, username, isLoggedIn }: AskFormProps) {
  const t = useTranslations("Chat");
  const router = useRouter();
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(allowAnonymous);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim()) return;

    if (!isLoggedIn) {
      // Funnel them to register/login!
      router.push(`/register?redirect=/profile/${username}/ask`);
      return;
    }

    setIsSubmitting(true);
    const supabase = createClient();
    
    // Check if asker_id is current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.push(`/register?redirect=/profile/${username}/ask`);
      return;
    }
    
    const { data: profile } = await supabase.from("profiles").select("id").eq("id", user.id).single();

    if (!profile) return;

    const { error } = await supabase.from("asks").insert({
      recipient_id: recipientId,
      asker_id: profile.id,
      content: content.trim(),
      is_anonymous: isAnonymous
    });

    setIsSubmitting(false);

    if (error) {
      console.error(error);
      alert("Failed to send ask.");
    } else {
      setContent("");
      alert("Ask sent successfully!");
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={isLoggedIn ? `Ask @${username} anything...` : `Sign in to ask @${username} a question!`}
          className="w-full min-h-[120px] p-3 rounded-lg border bg-background focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
          maxLength={500}
        />
        <div className="flex justify-between mt-2 text-xs text-muted-foreground">
          <span>{content.length}/500</span>
        </div>
      </div>

      <div className="flex items-center justify-between">
        {allowAnonymous && isLoggedIn ? (
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isAnonymous}
              onChange={(e) => setIsAnonymous(e.target.checked)}
              className="rounded border-gray-300 text-rose-500 focus:ring-rose-500"
            />
            <span className="text-sm font-medium">Send anonymously</span>
          </label>
        ) : (
          <div /> // Spacer
        )}

        <Button 
          type="submit" 
          disabled={!content.trim() || isSubmitting}
          className="bg-rose-500 hover:bg-rose-600 text-white"
        >
          {isSubmitting ? "Sending..." : (isLoggedIn ? "Send Ask" : "Join to Ask")}
        </Button>
      </div>
      
      {!isLoggedIn && (
        <div className="mt-6 text-center text-sm text-muted-foreground border-t pt-4">
          <p>Otkr is an invite-only community.</p>
          <p>You need an invite code to join and interact with @{username}.</p>
        </div>
      )}
    </form>
  );
}
