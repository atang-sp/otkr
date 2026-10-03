"use client";
import { useInterfaceText } from "@/hooks/use-interface-text";


import { getBottleTemplates } from "@/app/actions/bottles";
import { useEffect, useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from '@/i18n/routing';
import { Button } from "@/components/ui/button";

import { Database } from "@otkr/types";
import { DataLoadError } from '@/components/data-load-error';

export default function BottlesDiscoveryPage() {
  const ui = useInterfaceText();

  const t = useTranslations("Bottle");
  const [templates, setTemplates] = useState<Database['public']['Tables']['bottle_templates']['Row'][]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    async function loadTemplates() {
      try {
        const fetchedTemplates = await getBottleTemplates();
        if (active) setTemplates(fetchedTemplates);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void loadTemplates();
    return () => { active = false; };
  }, [attempt]);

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
          <Button><Plus className="w-4 h-4 mr-2" /> {ui("Mobile.p34")}</Button>
        </Link>
      </div>

      <div className="px-4 mb-10">
        <h2 className="text-xl font-semibold mb-4">{ui("Parity.allTemplates")}</h2>
        
        {isLoading ? (
          <div className="flex justify-center p-12">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : error ? <DataLoadError onRetry={() => { setError(false); setIsLoading(true); setAttempt(value => value + 1); }} /> : templates.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {templates.map(tpl => (
              <Link key={tpl.id} href={`/bottles/${tpl.id}`} className="block">
                <div className="p-4 border rounded-xl hover:border-pink-500 transition-colors bg-white dark:bg-zinc-950">
                  <h3 className="font-semibold text-lg">{!tpl.creator_id ? ui(tpl.title) : tpl.title}</h3>
                  {tpl.description && (
                    <p className="text-sm text-zinc-500 mt-1 line-clamp-2">
                      {!tpl.creator_id ? ui(tpl.description) : tpl.description}
                    </p>
                  )}
                  <div className="mt-3 text-xs text-zinc-400">
                    {ui('Parity.usageCount', { count: tpl.usage_count || 0 })}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        ) : (
          <div className="text-center p-12 text-muted-foreground">
            {ui("Parity.emptyTemplates")}</div>
        )}
      </div>
    </div>
  );
}
