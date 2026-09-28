"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";

export type FieldType = "slider" | "tags" | "text";

export interface BottleFieldSchema {
  fieldId: string;
  type: FieldType;
  label: string;
  options?: string[]; // for tags
  min?: number; // for slider
  max?: number; // for slider
}

interface BottleRendererProps {
  schema: BottleFieldSchema[];
  onSubmit: (answers: Record<string, any>) => void;
  isSubmitting?: boolean;
}

export function BottleRenderer({ schema, onSubmit, isSubmitting = false }: BottleRendererProps) {
  const [answers, setAnswers] = useState<Record<string, any>>(() => {
    // Initialize default values
    const initial: Record<string, any> = {};
    for (const field of schema) {
      if (field.type === "slider") initial[field.fieldId] = field.min ?? 0;
      if (field.type === "tags") initial[field.fieldId] = [];
      if (field.type === "text") initial[field.fieldId] = "";
    }
    return initial;
  });

  const handleSliderChange = (fieldId: string, value: number) => {
    setAnswers((prev) => ({ ...prev, [fieldId]: value }));
  };

  const handleTextChange = (fieldId: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [fieldId]: value }));
  };

  const toggleTag = (fieldId: string, tag: string) => {
    setAnswers((prev) => {
      const currentTags = (prev[fieldId] as string[]) || [];
      if (currentTags.includes(tag)) {
        return { ...prev, [fieldId]: currentTags.filter((t) => t !== tag) };
      } else {
        return { ...prev, [fieldId]: [...currentTags, tag] };
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(answers);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-xl mx-auto p-4 bg-white dark:bg-zinc-950 rounded-xl shadow-sm border">
      {schema.map((field) => (
        <div key={field.fieldId} className="space-y-2">
          <Label className="text-base font-semibold">{field.label}</Label>
          
          {field.type === "slider" && (
            <div className="flex items-center gap-4 py-2">
              <Slider
                min={field.min ?? 0}
                max={field.max ?? 100}
                step={1}
                value={[answers[field.fieldId] ?? 0]}
                onValueChange={(vals) => handleSliderChange(field.fieldId, vals[0])}
                className="flex-1"
              />
              <span className="text-sm font-medium w-8 text-center">
                {answers[field.fieldId]}
              </span>
            </div>
          )}

          {field.type === "tags" && field.options && (
            <div className="flex flex-wrap gap-2 mt-2">
              {field.options.map((option) => {
                const isSelected = answers[field.fieldId]?.includes(option);
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => toggleTag(field.fieldId, option)}
                    className={`px-3 py-1 text-sm rounded-full transition-colors border ${
                      isSelected
                        ? "bg-pink-500 text-white border-pink-500"
                        : "bg-zinc-100 text-zinc-700 border-transparent hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
                    }`}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
          )}

          {field.type === "text" && (
            <Input
              value={answers[field.fieldId] ?? ""}
              onChange={(e) => handleTextChange(field.fieldId, e.target.value)}
              placeholder="Enter your response..."
              className="mt-1"
            />
          )}
        </div>
      ))}
      
      <div className="pt-4">
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? "Submitting..." : "Submit Answers"}
        </Button>
      </div>
    </form>
  );
}
