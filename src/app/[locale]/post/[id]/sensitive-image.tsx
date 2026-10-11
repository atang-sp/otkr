"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { PostImage } from "@/components/post-image";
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
  const ui = useInterfaceText();

  const showNsfw = useNsfwPreference();
  const [locallyRevealed, setLocallyRevealed] = useState(false);
  const isRevealed = !isNsfw || (showNsfw && !sensitiveTag) || locallyRevealed;

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="relative w-full flex items-center justify-center overflow-hidden select-none"
    >
      <PostImage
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
            {sensitiveTag ? `${ui('Mobile.p7')}: ${sensitiveTag}` : ui('Mobile.p7')}
          </span>
          <span className="text-sm text-rose-300">{ui("Post.revealContent")}</span>
        </button>
      )}
    </div>
  );
}
