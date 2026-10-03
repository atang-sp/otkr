
import { getInterfaceText } from "@/i18n/interface-text";
import { Search } from "lucide-react";
import { Link } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { getLocale } from 'next-intl/server';

async function getTrendingTags(): Promise<{ tag: string; count: number }[]> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_trending_tags");

    if (error || !data) return [];

    return data;
  } catch {
    return [];
  }
}

export async function RightSidebar() {
  const ui = await getInterfaceText();
  const locale = await getLocale();

  const trendingTags = await getTrendingTags();

  return (
    <div data-site-right-sidebar className="w-[350px] shrink-0 hidden lg:block pl-8 py-3">
      <div className="w-[300px] fixed h-screen flex flex-col gap-4">
        {/* Search Bar */}
        <form action={`/${locale}`} method="get" className="relative sticky top-0 py-1 bg-background z-10">
          <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-muted-foreground">
            <Search className="w-[18px] h-[18px]" />
          </div>
          <input
            type="text"
            name="tag"
            maxLength={30}
            placeholder={ui("Parity.searchTags")}
            className="w-full bg-muted/50 text-foreground rounded-full py-[11px] pl-12 pr-4 focus:outline-none focus:ring-1 focus:ring-rose-500 focus:bg-background border border-transparent focus:border-rose-500 transition text-[15px]"
          />
        </form>

        {/* Trending Tags */}
        <div className="bg-card rounded-2xl p-4 mt-2 border border-border/50 shadow-sm">
          <h2 className="text-[20px] font-extrabold mb-4 text-foreground">
            {ui("Parity.trending")}</h2>
          {trendingTags.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {ui("Parity.emptyFeed")}</p>
          ) : (
            <div className="space-y-4">
              {trendingTags.map(({ tag, count }) => (
                <Link
                  key={tag}
                  href={`/?tag=${encodeURIComponent(tag)}`}
                  className="block group"
                >
                  <p className="text-[13px] text-muted-foreground leading-tight group-hover:text-rose-400 transition-colors">
                    {ui("Parity.trending")}</p>
                  <p className="font-bold text-[15px] text-foreground mt-0.5 leading-tight group-hover:text-rose-400 transition-colors">
                    #{tag}
                  </p>
                  <p className="text-[13px] text-muted-foreground mt-0.5 leading-tight">
                    {ui('Parity.postCount', { count })}
                  </p>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
