import type { PostWithAuthor } from "@/lib/supabase/types";
import { Link } from "@/i18n/routing";
import Image from "next/image";

export function TrailRenderer({ trail }: { trail: PostWithAuthor[] }) {
  if (!trail || trail.length === 0) return null;

  return (
    <div className="flex flex-col mb-3">
      {trail.map((t, i) => (
        <div key={t.id} className="flex flex-col">
          <div className="flex items-center gap-2 mb-1">
            <Link href={`/profile/${t.profiles?.username}`} className="font-bold text-[14px] hover:underline flex items-center gap-1.5">
              {t.profiles?.avatar_url ? (
                <Image src={t.profiles.avatar_url} alt="" width={16} height={16} className="rounded-full w-4 h-4 object-cover" />
              ) : (
                <div className="w-4 h-4 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center text-[8px] font-bold">
                  {t.profiles?.username?.[0]?.toUpperCase()}
                </div>
              )}
              {t.profiles?.username}
            </Link>
          </div>
          <div className="pl-3 border-l-2 border-border/50 pb-3 mb-1 text-[15px] text-foreground/90 whitespace-pre-wrap">
            {t.caption}
          </div>
        </div>
      ))}
    </div>
  );
}
