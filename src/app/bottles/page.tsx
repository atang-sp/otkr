"use client";

import { BottleGrid, BottleSection } from "@/components/bottles/bottle-grid";
import { Sidebar } from "@/components/sidebar";
import { RightSidebar } from "@/components/right-sidebar";
import { saveUserBottleAnswers, getBottleTemplates } from "@/app/actions/bottles";
import { useTransition, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

export default function BottlesDemoPage() {
  const [isPending, startTransition] = useTransition();
  const [template, setTemplate] = useState<any>(null);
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
        alert("保存成功！已同步至 Supabase！");
      } catch (error) {
        alert("保存失败，请确保你已经登录并且数据库结构已更新！");
      }
    });
  };

  return (
    <div className="flex justify-center w-full min-h-screen bg-background">
      <Sidebar />
      <main className="flex-1 max-w-2xl w-full sm:px-6 lg:max-w-3xl py-6 pb-20 border-x">
        <div className="px-4 mb-6">
          <h1 className="text-3xl font-bold">属性测试 (Demo)</h1>
          <p className="text-muted-foreground mt-2">
            滑动或点击瓶子来调整水位，生成你的专属属性图鉴。
          </p>
        </div>

        <div className="px-2">
          {isLoading ? (
            <div className="flex justify-center p-12">
              <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
          ) : template ? (
            <BottleGrid
              title={template.title}
              description={template.description}
              sections={template.sections}
              initialColor="#9370DB"
              isEditable={true}
              onSave={handleSave}
            />
          ) : (
            <div className="text-center p-12 text-muted-foreground">
              未找到模板，请确保已在 Supabase 运行了 SQL 建表脚本。
            </div>
          )}
        </div>
      </main>
      <RightSidebar />
    </div>
  );
}
