"use client";

import { Eye, EyeOff } from "lucide-react";
import { setNsfwPreference, useNsfwPreference } from "@/lib/nsfw-preference";

export function NsfwToggle() {
  const showNsfw = useNsfwPreference();

  const toggleNsfw = () => {
    setNsfwPreference(!showNsfw);
  };

  return (
    <button
      onClick={toggleNsfw}
      className="flex items-center justify-center p-2 rounded-full hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
      title={showNsfw ? "NSFW Content is Visible" : "NSFW Content is Blurred"}
    >
      {showNsfw ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
    </button>
  );
}
