import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { logout } from "@/app/auth/actions";
import { NsfwToggle } from "@/components/nsfw-toggle";

export async function Navbar() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // 如果已登录，拉取用户名（用 maybeSingle 避免找不到资料时抛错）
  let username: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .maybeSingle();
    username = profile?.username ?? null;
  }

  const displayName = username || (user?.email ? user.email.split("@")[0] : "user");

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/40 bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="max-w-7xl mx-auto flex h-14 items-center justify-between px-4 sm:px-6">
        {/* Logo */}
        <Link href="/" className="flex items-center font-bold text-xl tracking-tight">
          <span className="text-rose-400">OTK</span>
          <span className="text-foreground">r</span>
        </Link>

        {/* Nav links — 已登录才显示 */}
        {user && (
          <nav className="hidden md:flex items-center gap-6 text-sm text-muted-foreground">
            <Link href="/" className="hover:text-foreground transition-colors">
              Explore
            </Link>
            <Link href="/following" className="hover:text-foreground transition-colors">
              Following
            </Link>
            <Link href="/invites" className="hover:text-foreground transition-colors">
              Invites
            </Link>
            <Link href="/upload" className="hover:text-foreground transition-colors">
              + Post
            </Link>
          </nav>
        )}

        {/* Auth area */}
        <div className="flex items-center gap-2">
          <NsfwToggle />
          {user ? (
            <>
              <Link
                href={`/profile/${displayName}`}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                @{displayName}
              </Link>
              <form action={logout}>
                <Button variant="ghost" size="sm" type="submit">
                  Sign out
                </Button>
              </form>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className={buttonVariants({ variant: "ghost", size: "sm" })}
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ size: "sm" }),
                  "bg-rose-500 hover:bg-rose-600 text-white"
                )}
              >
                Request Invite
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
