import { Link } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { logout } from "@/app/auth/actions";
import { NsfwToggle } from "@/components/nsfw-toggle";
import { NotificationNav } from "@/components/notification-nav";
import {
  Home,
  Users,
  Ticket,
  Plus,
  User,
  LogOut,
  Inbox,
  MessageCircle,
  Sparkles,
  Settings,
  Globe,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import { LanguageSwitcher } from "./language-switcher";

export async function Sidebar() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const t = await getTranslations("Sidebar");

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
  const profileHref = `/profile/${encodeURIComponent(displayName)}`;

  return (
    <>
      <aside
        data-site-navigation
        className="w-[68px] xl:w-[275px] shrink-0 hidden sm:flex flex-col items-end pr-0 xl:pr-4"
      >
        <div className="w-[68px] xl:w-[275px] fixed h-screen flex flex-col pt-4 pb-6 overflow-y-auto no-scrollbar">
          {/* Logo */}
          <Link
            href="/"
            className="flex items-center justify-center xl:justify-start xl:px-4 mb-4"
          >
            <span className="font-bold text-2xl tracking-tight flex items-center">
              <span className="text-rose-400">OTK</span>
              <span className="text-foreground hidden xl:inline">r</span>
            </span>
          </Link>

          {/* Nav links */}
          <nav className="flex flex-col gap-2 w-full items-center xl:items-start">
            <Link
              href="/"
              title={t("explore")}
              className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
            >
              <Home className="w-6 h-6" />
              <span className="text-xl hidden xl:inline">{t("explore")}</span>
            </Link>

            {user && (
              <>
                <Link
                  href="/following"
                  title={t("following")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <Users className="w-6 h-6" />
                  <span className="text-xl hidden xl:inline">{t("following")}</span>
                </Link>
                <Link
                  href="/invites"
                  title={t("invites")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <Ticket className="w-6 h-6" />
                  <span className="text-xl hidden xl:inline">{t("invites")}</span>
                </Link>
                <Link
                  href="/bottles"
                  title={t("bottles")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <Sparkles className="w-6 h-6 text-purple-400" />
                  <span className="text-xl hidden xl:inline">{t("bottles")}</span>
                </Link>
                <Link
                  href="/asks/inbox"
                  title={t("askBox")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <Inbox className="w-6 h-6" />
                  <span className="text-xl hidden xl:inline">{t("askBox")}</span>
                </Link>
                <Link
                  href="/messages"
                  title={t("messages")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <MessageCircle className="w-6 h-6" />
                  <span className="text-xl hidden xl:inline">{t("messages")}</span>
                </Link>
                <NotificationNav />
                <Link
                  href={profileHref}
                  title={t("profile")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <User className="w-6 h-6" />
                  <span className="text-xl hidden xl:inline">{t("profile")}</span>
                </Link>
                <Link
                  href="/settings"
                  title={t("settings")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <Settings className="w-6 h-6" />
                  <span className="text-xl hidden xl:inline">{t("settings")}</span>
                </Link>
              </>
            )}

            {!user && (
              <>
                <Link
                  href="/bottles"
                  title={t("bottles")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <Sparkles className="w-6 h-6 text-purple-400" />
                  <span className="text-xl hidden xl:inline">{t("bottles")}</span>
                </Link>
                <Link
                  href="/login"
                  title={t("signIn")}
                  className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 rounded-full hover:bg-muted transition text-foreground w-max xl:w-full"
                >
                  <User className="w-6 h-6" />
                  <span className="text-xl hidden xl:inline">{t("signIn")}</span>
                </Link>
              </>
            )}

            {/* NSFW toggle spacing */}
            <div className="inline-flex items-center justify-center xl:justify-start gap-5 p-3 xl:px-4 xl:py-3 w-max xl:w-full text-foreground">
              <NsfwToggle />
              <span className="text-xl hidden xl:inline">{t("nsfwContent")}</span>
            </div>
          </nav>

          {/* Post Button */}
          {user ? (
            <Link
              href="/upload"
              className="mt-4 bg-rose-500 hover:bg-rose-600 text-white font-bold w-[52px] h-[52px] xl:w-[90%] xl:h-[52px] rounded-full flex items-center justify-center transition shadow-md mx-auto xl:mx-0"
            >
              <Plus className="w-6 h-6 xl:hidden" />
              <span className="hidden xl:inline text-[17px]">{t("post")}</span>
            </Link>
          ) : (
            <Link
              href="/register"
              className="mt-4 bg-rose-500 hover:bg-rose-600 text-white font-bold w-[52px] h-[52px] xl:w-[90%] xl:h-[52px] rounded-full flex items-center justify-center transition shadow-md mx-auto xl:mx-0"
            >
              <Plus className="w-6 h-6 xl:hidden" />
              <span className="hidden xl:inline text-[17px]">{t("requestInvite")}</span>
            </Link>
          )}

          {/* Bottom Profile / Logout */}
          {user && (
            <div className="mt-auto w-full flex flex-col gap-2 items-center xl:items-start pt-4 xl:w-[110%]">
              <Link
                href={profileHref}
                className="w-full flex items-center justify-center xl:justify-start gap-3 p-3 rounded-full hover:bg-muted cursor-pointer transition"
              >
                <div className="w-10 h-10 bg-rose-500/20 text-rose-300 rounded-full shrink-0 flex items-center justify-center font-bold">
                  {displayName.charAt(0).toUpperCase()}
                </div>
                <div className="hidden xl:block flex-1 min-w-0">
                  <p className="font-bold text-[15px] truncate text-foreground leading-tight">
                    @{displayName}
                  </p>
                </div>
              </Link>

              <form action={logout} className="w-full">
                <button
                  type="submit"
                  className="w-full flex items-center justify-center xl:justify-start gap-3 p-3 rounded-full hover:bg-rose-500/10 text-rose-400 transition cursor-pointer"
                >
                  <LogOut className="w-[22px] h-[22px]" />
                  <span className="hidden xl:inline font-medium text-[15px]">
                    {t("signOut")}
                  </span>
                </button>
              </form>
            </div>
          )}

          {/* Tablet quick language link */}
          <Link
            href="/settings"
            title={t("settings")}
            className="xl:hidden w-full flex items-center justify-center p-3 mt-2 rounded-full hover:bg-muted text-muted-foreground transition"
          >
            <Globe className="w-5 h-5" />
          </Link>

          {/* Desktop full language switcher */}
          <div className="mt-4 xl:w-full xl:flex xl:justify-start hidden">
            <LanguageSwitcher variant="inline" />
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header className="sm:hidden fixed inset-x-0 top-0 z-50 h-14 border-b border-border/70 bg-background/95 backdrop-blur-md flex items-center justify-between px-4">
        {user ? (
          <Link href={profileHref} aria-label={t("ariaProfile")}>
            <div className="w-8 h-8 bg-rose-500/20 text-rose-300 rounded-full flex items-center justify-center font-bold">
              {displayName.charAt(0).toUpperCase()}
            </div>
          </Link>
        ) : (
          <div className="w-8 h-8" />
        )}
        <Link href="/" className="font-bold text-xl tracking-tight flex items-center">
          <span className="text-rose-400">OTK</span>
          <span className="text-foreground">r</span>
        </Link>
        <Link href="/settings" aria-label={t("ariaSettings")} className="p-2 text-foreground">
          <Settings className="w-5 h-5" />
        </Link>
      </header>

      {/* Floating Action Button for Mobile */}
      {user && (
        <Link
          href="/upload"
          aria-label={t("ariaCreatePost")}
          className="sm:hidden fixed bottom-24 right-5 z-50 w-14 h-14 bg-rose-500 rounded-full flex items-center justify-center text-white shadow-lg shadow-rose-500/30"
        >
          <Plus className="w-6 h-6" />
        </Link>
      )}

      {/* Mobile Bottom Navigation */}
      <nav
        data-site-navigation
        aria-label="Mobile navigation"
        className="sm:hidden fixed inset-x-0 bottom-0 z-50 h-16 border-t border-border/70 bg-background/95 backdrop-blur-md flex items-center justify-around px-1 pb-safe"
      >
        <Link href="/" aria-label={t("ariaExplore")} className="p-3 text-foreground">
          <Home className="w-6 h-6" />
        </Link>
        {user ? (
          <>
            <Link
              href="/bottles"
              aria-label={t("ariaBottles")}
              className="p-3 text-foreground"
            >
              <Sparkles className="w-6 h-6 text-purple-400" />
            </Link>
            <Link
              href="/asks/inbox"
              aria-label={t("ariaInbox")}
              className="p-3 text-foreground"
            >
              <Inbox className="w-6 h-6" />
            </Link>
            <NotificationNav isMobile />
            <Link
              href="/messages"
              aria-label={t("messages")}
              className="p-3 text-foreground"
            >
              <MessageCircle className="w-6 h-6" />
            </Link>
          </>
        ) : (
          <>
            <Link
              href="/bottles"
              aria-label={t("ariaBottles")}
              className="p-3 text-foreground"
            >
              <Sparkles className="w-6 h-6 text-purple-400" />
            </Link>
            <Link
              href="/register"
              aria-label={t("ariaRegister")}
              className="p-3 text-foreground"
            >
              <Ticket className="w-6 h-6" />
            </Link>
            <Link
              href="/login"
              aria-label={t("ariaSignIn")}
              className="p-3 text-foreground"
            >
              <User className="w-6 h-6" />
            </Link>
          </>
        )}
      </nav>
    </>
  );
}
