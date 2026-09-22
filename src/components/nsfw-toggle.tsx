"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";

export function NsfwToggle() {
  const [mounted, setMounted] = useState(false);
  const [showNsfw, setShowNsfw] = useState(false);

  useEffect(() => {
    const pref = localStorage.getItem("nsfw_preference");
    setShowNsfw(pref === "show_all");
    setMounted(true);
  }, []);

  const toggleNsfw = () => {
    const nextVal = !showNsfw;
    setShowNsfw(nextVal);
    localStorage.setItem("nsfw_preference", nextVal ? "show_all" : "blur");
    // Dispatch a custom event so other components (like MasonryFeed) can react
    window.dispatchEvent(new Event("nsfw_preference_changed"));
  };

  if (!mounted) return null;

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
