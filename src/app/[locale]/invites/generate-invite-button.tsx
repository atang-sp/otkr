"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { generateInvite } from "./actions";
import { useInterfaceText } from '@/hooks/use-interface-text';

export function GenerateInviteButton({ disabled }: { disabled: boolean }) {
  const ui = useInterfaceText();
  const [isPending, startTransition] = useTransition();

  const handleGenerate = () => {
    startTransition(async () => {
      const result = await generateInvite();
      if (result?.error) {
        alert(ui('Invites.failure'));
      }
    });
  };

  return (
    <Button
      onClick={handleGenerate}
      disabled={disabled || isPending}
      size="sm"
      className="bg-rose-500 hover:bg-rose-600 text-white"
    >
      <Plus className="w-4 h-4 mr-1" />
      {ui(isPending ? 'Notifications.loading' : 'Parity.generate')}
    </Button>
  );
}
