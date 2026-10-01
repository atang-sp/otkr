"use client";

import { getBottleTemplates } from "@/app/actions/bottles";
import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";

import { Database } from "@otkr/types";

export default function BottlesDiscoveryPage() {
  const t = useTranslations("Bottle");
  const [templates, setTemplates] = useState<Database['public']['Tables']['bottle_templates']['Row'][]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadTemplates() {
      try {
        const fetchedTemplates = await getBottleTemplates();
        setTemplates(fetchedTemplates || []);
      } catch (error) {
        console.error("Failed to load templates", error);
      } finally {
        setIsLoading(false);
      }
    }
    loadTemplates();
  }, []);

  return (
    <div className="w-full sm:px-6 py-6 pb-20">
      <div className="px-4 mb-6 flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold">{t("page_title")}</h1>
          <p className="text-muted-foreground mt-2">
            {t("page_desc")}
          </p>
        </div>
        <Link href="/bottles/create">
          <Button><Plus className="w-4 h-4 mr-2" /> Create Template</Button>
        </Link>
      </div>

      <div className="px-4 mb-10">
        <h2 className="text-xl font-semibold mb-4">All Templates</h2>
        
        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : templates.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {templates.map(tpl => (
              <Link key={tpl.id} href={`/bottles/${tpl.id}`} className="block">
                <div className="p-4 border rounded-xl hover:border-pink-500 transition-colors bg-white dark:bg-zinc-950">
                  <h3 className="font-semibold text-lg">{t.has(tpl.title) ? t(tpl.title) : tpl.title}</h3>
                  {tpl.description && (
                    <p className="text-sm text-zinc-500 mt-1 line-clamp-2">
                      {t.has(tpl.description) ? t(tpl.description) : tpl.description}
                    </p>
                  )}
                  <div className="mt-3 text-xs text-zinc-400">
                    Used {tpl.usage_count} times
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="text-center p-12 text-muted-foreground">
            No templates found. Be the first to create one!
          </div>
        )}
      </div>
    </div>
  );
}
