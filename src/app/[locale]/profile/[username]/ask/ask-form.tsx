"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/routing";
import { createAsk } from '@otkr/api';
import { createClient } from "@/lib/supabase/client";

interface AskFormProps {
  recipientId: string;
  allowAnonymous: boolean;
  username: string;
  isLoggedIn: boolean;
}

export function AskForm({ recipientId, allowAnonymous, username, isLoggedIn }: AskFormProps) {
  const ui = useInterfaceText();

  const t = useTranslations("Chat");
  const router = useRouter();
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(allowAnonymous);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || isSubmitting) return;
    if (!isLoggedIn) { router.push('/register?redirect=' + encodeURIComponent('/profile/' + username + '/ask')); return; }
    setIsSubmitting(true); setError(''); setSent(false);
    try {
      const client = createClient();
      const { data: { user }, error: authError } = await client.auth.getUser();
      if (authError || !user) throw new Error();
      await createAsk(client, { recipient_id: recipientId, asker_id: user.id, content, is_anonymous: allowAnonymous && isAnonymous });
      setContent(''); setSent(true);
    } catch { setError(ui('Mobile.p31')); }
    finally { setIsSubmitting(false); }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <p role="alert" className="text-destructive">{error}</p>}
      {sent && <p role="status" className="text-green-500">{ui("Mobile.p27")}</p>}
      <div>
        <textarea
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={ui("Parity.askTo", { username })}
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
            <span className="text-sm font-medium">{ui("Mobile.p25")}</span>
          </label>
        ) : (
          <div /> // Spacer
        )}

        <Button 
          type="submit" 
          disabled={!content.trim() || isSubmitting}
          className="bg-rose-500 hover:bg-rose-600 text-white"
        >
          {isSubmitting ? ui("Auth.checking") : (isLoggedIn ? ui("Mobile.p26") : ui("Auth.joinWithInvite"))}
        </Button>
      </div>
      
      {!isLoggedIn && (
        <div className="mt-6 text-center text-sm text-muted-foreground border-t pt-4">
          <p>{ui("Auth.inviteOnlyAdults")}</p>
          <p>{ui("Auth.inviteOnlyHint")}</p>
        </div>
      )}
    </form>
  );
}
