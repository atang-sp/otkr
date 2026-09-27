"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/routing";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";

type Profile = {
  username: string;
  avatar_url: string | null;
};

type Ask = {
  id: string;
  content: string;
  is_anonymous: boolean;
  status: string;
  created_at: string;
  asker_id: string | null;
  profiles: Profile | null;
};

export function InboxClient({ initialAsks }: { initialAsks: Ask[] }) {
  const t = useTranslations("Chat");
  const router = useRouter();
  const [selectedAsks, setSelectedAsks] = useState<Set<string>>(new Set());

  const toggleAsk = (id: string) => {
    const newSet = new Set(selectedAsks);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedAsks(newSet);
  };

  const handleAnswerSelected = () => {
    if (selectedAsks.size === 0) return;
    const askIds = Array.from(selectedAsks).join(",");
    router.push(`/upload?asks=${askIds}`);
  };

  if (initialAsks.length === 0) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        {t("emptyInbox")}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">
          {t("selectedCount", { count: selectedAsks.size })}
        </span>
        <Button 
          onClick={handleAnswerSelected}
          disabled={selectedAsks.size === 0}
          className="bg-rose-500 hover:bg-rose-600 text-white"
        >
          {t("answerSelected")}
        </Button>
      </div>

      <div className="grid gap-4">
        {initialAsks.map((ask) => (
          <Card 
            key={ask.id} 
            className={`cursor-pointer transition-colors ${selectedAsks.has(ask.id) ? 'border-rose-500 bg-rose-500/5' : ''}`}
            onClick={() => toggleAsk(ask.id)}
          >
            <CardContent className="p-4 flex gap-4 items-start">
              <div className="pt-1">
                <input 
                  type="checkbox"
                  checked={selectedAsks.has(ask.id)}
                  onChange={() => toggleAsk(ask.id)}
                  className="w-5 h-5 rounded border-gray-300 text-rose-500 focus:ring-rose-500"
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
              <div className="flex-1 space-y-1">
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {ask.is_anonymous || !ask.profiles ? t("anonymous") : `@${ask.profiles.username}`}
                  </span>
                  <span>•</span>
                  <span>{new Date(ask.created_at).toLocaleDateString()}</span>
                </div>
                <p className="text-base whitespace-pre-wrap">{ask.content}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
