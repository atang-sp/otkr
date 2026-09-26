"use client";

import { Bottle } from "./bottle";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Download, Save } from "lucide-react";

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
}: BottleGridProps) {
  const [answers, setAnswers] = useState<Record<string, number>>(initialAnswers);
  const [colorHex, setColorHex] = useState(initialColor);
  const [isSaving, setIsSaving] = useState(false);

  const handleLevelChange = (label: string, newLevel: number) => {
    setAnswers((prev) => ({
      ...prev,
      [label]: newLevel,
    }));
  };

  const handleSave = async () => {
    if (onSave) {
      setIsSaving(true);
      await onSave(answers, colorHex);
      setIsSaving(false);
    }
  };

  const handleExport = () => {
    // Note: html2canvas integration would go here.
    // For now we just alert the user.
    alert("生成分享海报的功能即将上线！");
  };

  return (
    <div className="w-full max-w-4xl mx-auto p-4 sm:p-6 bg-card rounded-2xl border shadow-sm">
      <div className="text-center mb-8 space-y-2">
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">{title}</h2>
        {description && (
          <p className="text-muted-foreground text-sm max-w-xl mx-auto">
            {description}
          </p>
        )}
      </div>

      {isEditable && (
        <div className="flex flex-wrap items-center justify-center gap-3 mb-8 bg-muted/50 p-4 rounded-xl">
          <span className="text-sm font-medium text-muted-foreground">选择液体颜色:</span>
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
                aria-label={`Select color ${c}`}
              />
            ))}
          </div>
        </div>
      )}

      {/* Grid of Bottles grouped by sections */}
      <div className="space-y-12" id="bottle-export-container">
        {sections.map((section, idx) => (
          <div key={idx} className="space-y-6">
            <h3 className="text-lg font-semibold border-b pb-2 flex items-center gap-2">
              <span className="w-2 h-6 rounded-full" style={{ backgroundColor: colorHex }} />
              {section.section_name}
            </h3>
            <div className="flex flex-wrap gap-x-6 gap-y-8 justify-center sm:justify-start">
              {section.labels.map((label) => (
                <Bottle
                  key={label}
                  label={label}
                  level={answers[label] || 0}
                  colorHex={colorHex}
                  isEditable={isEditable}
                  onChange={(val) => handleLevelChange(label, val)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row items-center justify-center gap-4 mt-12 pt-6 border-t">
        {isEditable && (
          <Button onClick={handleSave} disabled={isSaving} className="w-full sm:w-auto">
            <Save className="w-4 h-4 mr-2" />
            {isSaving ? "保存中..." : "保存我的属性"}
          </Button>
        )}
        <Button variant="outline" onClick={handleExport} className="w-full sm:w-auto">
          <Download className="w-4 h-4 mr-2" />
          生成分享海报
        </Button>
      </div>
    </div>
  );
}
