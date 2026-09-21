import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { logout } from "@/app/auth/actions";

export async function Navbar() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  // 如果已登录，拉取用户名
  let username: string | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .single();
    username = profile?.username ?? null;
  }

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
            <Link href="/upload" className="hover:text-foreground transition-colors">
              + Post
            </Link>
          </nav>
        )}

        {/* Auth area */}
        <div className="flex items-center gap-2">
          {user ? (
            <>
              <Link
                href={`/profile/${username}`}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                @{username}
              </Link>
              <form action={logout}>
                <Button variant="ghost" size="sm" type="submit">
                  Sign out
                </Button>
              </form>
            </>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/login">Sign in</Link>
              </Button>
              <Button
                size="sm"
                className="bg-rose-500 hover:bg-rose-600 text-white"
                asChild
              >
                <Link href="/register">Request Invite</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
