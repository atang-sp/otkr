"use client";

import { BottleGrid } from "@/components/bottles/bottle-grid";
import { saveUserBottleAnswers, getBottleTemplates } from "@/app/actions/bottles";
import { useTransition, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";

import { Database } from "@/lib/supabase/types";

export default function BottlesDemoPage() {
  const t = useTranslations("Bottle");
  const [, startTransition] = useTransition();
  const [template, setTemplate] = useState<Database['public']['Tables']['bottle_templates']['Row'] | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadTemplate() {
      try {
        const templates = await getBottleTemplates();
        // 取出我们刚才用 SQL 插入的那条官方预设模板
        if (templates && templates.length > 0) {
          setTemplate(templates[0]);
        }
      } catch (error) {
        console.error("Failed to load template", error);
      } finally {
        setIsLoading(false);
      }
    }
    loadTemplate();
  }, []);

  const handleSave = async (answers: Record<string, number>, color: string) => {
    if (!template) return;
    startTransition(async () => {
      try {
        await saveUserBottleAnswers(template.id, answers, color);
        alert(t("save_success"));
      } catch {
        alert(t("save_failed"));
      }
    });
  };

  return (
    <div className="w-full sm:px-6 py-6 pb-20">
      <div className="px-4 mb-6">
        <h1 className="text-3xl font-bold">{t("page_title")}</h1>
        <p className="text-muted-foreground mt-2">
          {t("page_desc")}
        </p>
      </div>

      <div className="px-2">
        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : template ? (
          <BottleGrid
            title={t.has(template.title) ? t(template.title) : template.title}
            description={template.description && t.has(template.description) ? t(template.description) : (template.description || undefined)}
            sections={(template.sections as any).map((sec: any) => ({
              ...sec,
              section_name: t.has(sec.section_name) ? t(sec.section_name) : sec.section_name,
              labels: sec.labels.map((lbl: string) => t.has(lbl) ? t(lbl) : lbl)
            }))}
            initialColor="#9370DB"
            isEditable={true}
            onSave={handleSave}
          />
        ) : (
          <div className="text-center p-12 text-muted-foreground">
            {t("loading")}
          </div>
        )}
      </div>
    </div>
  );
}
