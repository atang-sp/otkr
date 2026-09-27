import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { Link } from "@/i18n/routing";
import { Heart, MessageCircle, Repeat2, UserPlus, Ticket } from "lucide-react";

function formatTimeAgo(dateString: string) {
  const date = new Date(dateString);
  const now = new Date();
  const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffInSeconds < 60) return `${diffInSeconds}s`;
  const diffInMinutes = Math.floor(diffInSeconds / 60);
  if (diffInMinutes < 60) return `${diffInMinutes}m`;
  const diffInHours = Math.floor(diffInMinutes / 60);
  if (diffInHours < 24) return `${diffInHours}h`;
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInDays < 30) return `${diffInDays}d`;
  
  return date.toLocaleDateString();
}

export default async function NotificationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: notifications } = await (supabase as any)
    .from("notifications")
    .select(`
      id,
      type,
      is_read,
      created_at,
      post_id,
      actor_id,
      actor:profiles!notifications_actor_id_fkey(username, avatar_url)
    `)
    .eq("recipient_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  // Mark all as read (do this async in the background if possible, or wait)
  // For a Server Component, doing a side effect in render is fine but we can just update them
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  if (notifications?.some((n: any) => !n.is_read)) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (supabase as any)
      .from("notifications")
      .update({ is_read: true })
      .eq("recipient_id", user.id)
      .eq("is_read", false);
  }

  return (
    <main className="w-full max-w-2xl mx-auto px-4 py-8 mb-20 sm:mb-0">
      <h1 className="text-2xl font-bold mb-6 tracking-tight">Notifications</h1>
      
      <div className="flex flex-col gap-4">
        {!notifications || notifications.length === 0 ? (
          <div className="text-center text-muted-foreground py-10">
            No notifications yet.
          </div>
        ) : (
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          notifications.map((notif: any) => {
            const actor = notif.actor;
            const actorName = actor?.username || "Someone";
            let icon = null;
            let text = "";
            let link = `/profile/${encodeURIComponent(actorName)}`;

            if (notif.type === 'LIKE') {
              icon = <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />;
              text = "liked your post";
              if (notif.post_id) link = `/post/${notif.post_id}`;
            } else if (notif.type === 'COMMENT') {
              icon = <MessageCircle className="w-6 h-6 text-blue-500 fill-blue-500" />;
              text = "commented on your post";
              if (notif.post_id) link = `/post/${notif.post_id}`;
            } else if (notif.type === 'REPOST') {
              icon = <Repeat2 className="w-6 h-6 text-green-500" />;
              text = "reposted your post";
              if (notif.post_id) link = `/post/${notif.post_id}`;
            } else if (notif.type === 'FOLLOW') {
              icon = <UserPlus className="w-6 h-6 text-purple-500" />;
              text = "followed you";
            } else if (notif.type === 'INVITE_JOINED') {
              icon = <Ticket className="w-6 h-6 text-amber-500" />;
              text = "joined using your invite code";
            }

            return (
              <Link 
                key={notif.id} 
                href={link}
                className={`flex items-center gap-4 p-4 rounded-xl border transition hover:bg-muted ${notif.is_read ? 'bg-card border-border/40' : 'bg-muted/50 border-border'}`}
              >
                <div className="shrink-0 flex items-center justify-center">
                  {icon}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[15px]">
                    <span className="font-bold hover:underline cursor-pointer">
                      {actorName}
                    </span>{" "}
                    <span className="text-muted-foreground">{text}</span>
                  </p>
                </div>
                <div className="shrink-0 text-sm text-muted-foreground">
                  {formatTimeAgo(notif.created_at)}
                </div>
              </Link>
            );
          })
        )}
      </div>
    </main>
  );
}
