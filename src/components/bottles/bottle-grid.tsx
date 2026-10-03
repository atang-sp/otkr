"use client";

import { bottleCompatibility } from "@otkr/api";
import { Bottle } from "./bottle";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Download, Save, Loader2 } from "lucide-react";
import * as htmlToImage from "html-to-image";
import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from "next-intl";
import { useInterfaceText } from '@/hooks/use-interface-text';

export interface BottleSection {
  section_name: string;
  labels: string[];
}

interface BottleGridProps {
  title: string;
  description?: string;
  sections: BottleSection[];
  initialAnswers?: Record<string, number>;
  initialColor?: string;
  isEditable?: boolean;
  onSave?: (answers: Record<string, number>, color: string) => void;
  username?: string;
  viewerAnswers?: Record<string, number>;
  localizeLabels?: boolean;
}

const PRESET_COLORS = [
  "#FF69B4", // Hot Pink
  "#9370DB", // Medium Purple
  "#4169E1", // Royal Blue
  "#32CD32", // Lime Green
  "#FF8C00", // Dark Orange
  "#FF3333", // Red
  "#333333", // Dark/Black
];

export function BottleGrid({
  title,
  description,
  sections,
  initialAnswers = {},
  initialColor = "#FF69B4",
  isEditable = false,
  onSave,
  username,
  viewerAnswers,
  localizeLabels = false,
}: BottleGridProps) {
  const t = useTranslations("Bottle");
  const ui = useInterfaceText();
  const [answers, setAnswers] = useState<Record<string, number>>(initialAnswers);
  const [colorHex, setColorHex] = useState(initialColor);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const posterRef = useRef<HTMLDivElement>(null);

  const { percentage: compatibility, overlap } = bottleCompatibility(initialAnswers, !isEditable ? viewerAnswers : {});
  const handleLevelChange = (label: string, newLevel: number) => {
    setAnswers((prev) => ({
      ...prev,
      [label]: newLevel,
    }));
  };

  const handleSave = async () => {
    if (onSave) {
      setIsSaving(true);
      try { await onSave(answers, colorHex); } finally { setIsSaving(false); }
    }
  };

  const handleExport = async () => {
    if (!posterRef.current) return;
    try {
      setIsExporting(true);
      // Wait for React to hide controls and render the QR code
      await new Promise((resolve) => setTimeout(resolve, 100));

      const dataUrl = await htmlToImage.toPng(posterRef.current, {
        quality: 1.0,
        pixelRatio: 2,
        backgroundColor: "var(--card)", // Ensure solid background (since bg-card might not capture perfectly if transparent)
        style: {
          transform: "none",
        },
      });

      const link = document.createElement("a");
      link.download = `${username ? username + "-" : ""}attributes-poster.png`;
      link.href = dataUrl;
      link.click();
    } catch (err) {
      console.error("Failed to generate poster:", err);
      alert(t("generate_poster_failed") || "Failed to generate poster, please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div 
      ref={posterRef}
      className="w-full max-w-4xl mx-auto p-4 sm:p-6 bg-card rounded-2xl border shadow-sm relative overflow-hidden"
    >
      {viewerAnswers && !isEditable && compatibility !== null && (
        <div className="absolute top-4 right-4 sm:top-6 sm:right-6 bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-full flex items-center gap-1.5">
          <span className="text-sm">🔥</span>
          <span className="text-sm font-bold text-rose-500">{t('match', { percentage: compatibility })}</span>
        </div>
      )}
      
      <div className="text-center mb-8 space-y-2">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h2>
        {description && (
          <p className="text-muted-foreground text-sm max-w-xl mx-auto">
            {description}
          </p>
        )}
      </div>

      {!isExporting && isEditable && (
        <div className="flex flex-wrap items-center justify-center gap-3 mb-8 bg-muted/50 p-4 rounded-xl">
          <span className="text-sm font-medium text-muted-foreground">{t("select_color")}</span>
          <div className="flex gap-2">
            {PRESET_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => setColorHex(c)}
                className="w-6 h-6 rounded-full border-2 transition-transform hover:scale-110"
                style={{
                  backgroundColor: c,
                  borderColor: colorHex === c ? "currentColor" : "transparent",
                }}
                aria-label={`${t('select_color')}: ${c}`}
              />
            ))}
          </div>
        </div>
      )}

      {viewerAnswers && overlap.length > 0 && <p className="text-center text-rose-500 mb-4">{overlap.map(label => localizeLabels ? ui(label) : label).join(" · ")}</p>}
      {/* Grid of Bottles grouped by sections */}
      <div className="space-y-12" id="bottle-export-container">
        {sections.map((section, idx) => (
          <div key={idx} className="space-y-6">
            <h3 className="text-lg font-semibold border-b pb-2 flex items-center gap-2">
              <span className="w-2 h-6 rounded-full" style={{ backgroundColor: colorHex }} />
              {localizeLabels ? ui(section.section_name) : section.section_name}
            </h3>
            <div className="flex flex-wrap gap-x-6 gap-y-8 justify-center sm:justify-start">
              {section.labels.map((label) => (
                <Bottle
                  key={label}
                  label={localizeLabels ? ui(label) : label}
                  level={answers[label] || 0}
                  colorHex={colorHex}
                  isEditable={isEditable}
                  onChange={(val) => handleLevelChange(label, val)}
                  viewerLevel={viewerAnswers?.[label]}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Action Buttons */}
      {!isExporting && (
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-12 pt-6 border-t">
          {isEditable && (
            <Button onClick={handleSave} disabled={isSaving} className="w-full sm:w-auto">
              <Save className="w-4 h-4 mr-2" />
              {isSaving ? t("saving") : t("save")}
            </Button>
          )}
          <Button variant="outline" onClick={handleExport} disabled={isExporting} className="w-full sm:w-auto">
            {isExporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
            {isExporting ? t("generating") : t("generate_poster")}
          </Button>
        </div>
      )}

      {/* Poster Footer (Only visible during export) */}
      {isExporting && (
        <div className="mt-12 pt-6 border-t flex flex-col items-center justify-center space-y-4">
          <QRCodeSVG 
            value={typeof window !== "undefined" ? window.location.href : "https://otkr.com"} 
            size={80}
            level="L"
            includeMargin={false}
          />
          <div className="text-center space-y-1">
            {username && (
              <p className="font-semibold text-lg">@{username}</p>
            )}
            <p className="text-xs text-muted-foreground">{t("scan_qr")}</p>
          </div>
        </div>
      )}
    </div>
  );
}
