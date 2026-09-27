"use client";

import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { generateInvite } from "./actions";

export function GenerateInviteButton({ disabled }: { disabled: boolean }) {
  const [isPending, startTransition] = useTransition();

  const handleGenerate = () => {
    startTransition(async () => {
      const result = await generateInvite();
      if (result?.error) {
        alert(result.error);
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
      {isPending ? "Generating..." : "Generate Code"}
    </Button>
  );
}
