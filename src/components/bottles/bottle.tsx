"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { useId, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface BottleProps {
  label: string;
  level: number; // 0 to 100
  colorHex?: string;
  isEditable?: boolean;
  onChange?: (newLevel: number) => void;
  viewerLevel?: number; // Level of the viewer for this label
}

export function Bottle({
  label,
  level,
  colorHex = "#FF69B4",
  isEditable = false,
  onChange,
  viewerLevel,
}: BottleProps) {
  const ui = useInterfaceText();

  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const isMatch = !isEditable && level > 50 && viewerLevel !== undefined && viewerLevel > 50;

  const calculateLevel = (clientY: number) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const yFromBottom = rect.bottom - clientY;
    let newLevel = (yFromBottom / rect.height) * 100;
    newLevel = Math.max(0, Math.min(100, newLevel)); // clamp
    if (onChange) {
      onChange(Math.round(newLevel));
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!isEditable) return;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    calculateLevel(e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isEditable || !isDragging) return;
    calculateLevel(e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!isEditable) return;
    setIsDragging(false);
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const safeId = useId().replace(/[^a-zA-Z0-9]/g, '');

  return (
    <div className="flex flex-col items-center gap-2 select-none group w-24">
      {/* SVG Container for the bottle */}
      <div
        ref={containerRef}
        role={isEditable ? 'slider' : 'img'}
        aria-label={label}
        aria-valuemin={isEditable ? 0 : undefined}
        aria-valuemax={isEditable ? 100 : undefined}
        aria-valuenow={isEditable ? level : undefined}
        tabIndex={isEditable ? 0 : undefined}
        onKeyDown={event => {
          if (!isEditable || !onChange) return;
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? 100 : ['ArrowUp', 'ArrowRight'].includes(event.key) ? Math.min(100, level + 5) : ['ArrowDown', 'ArrowLeft'].includes(event.key) ? Math.max(0, level - 5) : null;
          if (next !== null) { event.preventDefault(); onChange(next); }
        }}
        className={cn(
          "relative w-16 h-24 sm:w-20 sm:h-28 cursor-pointer transition-transform touch-none",
          isEditable && "group-hover:scale-105 active:scale-95"
        )}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <svg
          viewBox="0 0 100 150"
          className="absolute inset-0 w-full h-full drop-shadow-sm pointer-events-none"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <clipPath id={`bottle-mask-${safeId}`}>
              <path d="M35 10 C35 5 40 0 50 0 C60 0 65 5 65 10 V40 C65 45 70 50 80 60 C95 75 100 90 100 110 C100 135 80 150 50 150 C20 150 0 135 0 110 C0 90 5 75 20 60 C30 50 35 45 35 40 V10 Z" />
            </clipPath>
          </defs>

          {/* Background of the bottle */}
          <path
            d="M35 10 C35 5 40 0 50 0 C60 0 65 5 65 10 V40 C65 45 70 50 80 60 C95 75 100 90 100 110 C100 135 80 150 50 150 C20 150 0 135 0 110 C0 90 5 75 20 60 C30 50 35 45 35 40 V10 Z"
            fill="rgba(150, 150, 150, 0.1)"
            stroke="currentColor"
            strokeWidth="4"
            className="text-muted-foreground/30"
          />
          
          {/* The Liquid Container */}
          <g clipPath={`url(#bottle-mask-${safeId})`}>
            {/* The Liquid itself */}
            <rect
              x="0"
              y={150 - (level / 100) * 150}
              width="100"
              height={(level / 100) * 150}
              fill={colorHex}
              opacity={level > 0 ? 0.9 : 0}
              style={{ transition: isDragging ? "none" : "all 150ms ease-out" }}
            />
            {/* Gloss/Shine effect on the liquid */}
            <rect
              x="0"
              y={150 - (level / 100) * 150}
              width="100"
              height="2"
              fill="rgba(255,255,255,0.4)"
              opacity={level > 0 ? 1 : 0}
              style={{ transition: isDragging ? "none" : "all 150ms ease-out" }}
            />
            <polygon
              points={`70,${150 - (level / 100) * 150} 80,${150 - (level / 100) * 150} 75,150 65,150`}
              fill="rgba(255,255,255,0.2)"
              style={{ mixBlendMode: "overlay", transition: isDragging ? "none" : "all 150ms ease-out" }}
              opacity={level > 0 ? 1 : 0}
            />
          </g>
        </svg>

        {/* Bottle Highlights */}
        <svg
          viewBox="0 0 100 150"
          className="absolute inset-0 w-full h-full pointer-events-none"
          fill="none"
        >
          <path
            d="M35 10 C35 5 40 0 50 0 C60 0 65 5 65 10 V40 C65 45 70 50 80 60 C95 75 100 90 100 110 C100 135 80 150 50 150 C20 150 0 135 0 110 C0 90 5 75 20 60 C30 50 35 45 35 40 V10 Z"
            stroke="currentColor"
            strokeWidth="4"
            className="text-foreground/20"
          />
          <path
            d="M 15 110 C 15 95 25 80 35 65"
            stroke="white"
            strokeWidth="4"
            strokeLinecap="round"
            className="opacity-40"
          />
        </svg>
      </div>
      <div className="flex flex-col items-center gap-0.5">
        <span className={cn(
          "text-sm font-medium text-center leading-tight transition-colors",
          isMatch ? "text-rose-500 font-bold drop-shadow-[0_0_8px_rgba(244,63,94,0.5)]" : "text-foreground/90"
        )}>
          {label}
        </span>
        {isEditable ? (
          <span className="text-[11px] text-muted-foreground font-mono bg-muted px-1.5 rounded-md">
            {level}%
          </span>
        ) : (
          isMatch && (
            <span className="text-[10px] text-rose-500 font-bold bg-rose-500/10 px-1.5 rounded flex items-center gap-0.5 mt-0.5">
              <span>💖</span> {ui("Parity.matchLabel")}</span>
          )
        )}
      </div>
    </div>
  );
}
