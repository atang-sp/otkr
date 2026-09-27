"use client";

import Image from "next/image";
import { useState } from "react";
import { EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { useNsfwPreference } from "@/lib/nsfw-preference";

export function SensitivePostImage({
  src,
  alt,
  width,
  height,
  isNsfw,
  sensitiveTag,
}: {
  src: string;
  alt: string;
  width: number;
  height: number;
  isNsfw: boolean;
  sensitiveTag?: string | null;
}) {
  const showNsfw = useNsfwPreference();
  const [locallyRevealed, setLocallyRevealed] = useState(false);
  const isRevealed = !isNsfw || (showNsfw && !sensitiveTag) || locallyRevealed;

  return (
    <div className="relative w-full flex items-center justify-center overflow-hidden">
      <Image
        src={src}
        alt={alt}
        width={width}
        height={height}
        className={cn(
          "w-full h-auto max-h-[85vh] object-contain transition duration-300",
          !isRevealed && "blur-2xl scale-105"
        )}
        priority
      />
      {!isRevealed && (
        <button
          type="button"
          onClick={() => setLocallyRevealed(true)}
          className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/50 text-white"
        >
          <EyeOff className="w-8 h-8" />
          <span className="font-semibold">
            {sensitiveTag ? `Content Warning: ${sensitiveTag}` : "Sensitive content"}
          </span>
          <span className="text-sm text-rose-300">Click to show</span>
        </button>
      )}
    </div>
  );
}
