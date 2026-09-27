import { Link } from "@/i18n/routing";
import { ArrowUpRight, LockKeyhole, UsersRound } from "lucide-react";
import { LoginForm } from "./login-form";
import { LanguageSwitcher } from "@/components/language-switcher";
import { getTranslations } from "next-intl/server";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string; error?: string; notice?: string }>;
}) {
  const params = await searchParams;
  const t = await getTranslations("Auth");
  return (
    <div
      data-auth-screen
      className="min-h-screen w-full bg-[#100d11] text-stone-100 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(420px,0.9fr)]"
    >
      <section className="relative isolate flex min-h-[320px] flex-col overflow-hidden border-b border-white/10 bg-[radial-gradient(circle_at_20%_20%,#703349_0%,#351c2a_38%,#171116_75%)] px-7 py-8 sm:px-12 lg:min-h-screen lg:justify-between lg:border-r lg:border-b-0 lg:px-16 lg:py-12">
        <div className="pointer-events-none absolute -right-28 -bottom-72 h-[620px] w-[620px] rounded-full border border-rose-200/10 sm:-right-8 lg:-right-52 lg:-bottom-40 lg:h-[800px] lg:w-[800px]" />
        <div className="pointer-events-none absolute -right-8 -bottom-56 h-[440px] w-[440px] rounded-full border border-rose-200/10 sm:right-20 lg:-right-12 lg:-bottom-12 lg:h-[590px] lg:w-[590px]" />
        <div className="pointer-events-none absolute right-20 -bottom-28 h-[280px] w-[280px] rounded-full border border-rose-200/10 lg:right-28 lg:bottom-20 lg:h-[380px] lg:w-[380px]" />

        <Link href="/login" className="relative z-10 flex w-fit items-center gap-3 text-2xl font-black tracking-tight">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-400 text-[#220f19]">O</span>
          <span>OTKr</span>
        </Link>

        <div className="relative z-10 mt-16 max-w-2xl sm:mt-20 lg:my-auto">
          <p className="mb-5 text-xs font-bold tracking-[0.3em] text-rose-200/80 uppercase">{t("slogan1")}</p>
          <h1 className="text-4xl leading-[1.08] font-black tracking-tight sm:text-6xl lg:text-[clamp(3.5rem,5.4vw,6rem)]">
            {t("heroTitle1")}<br />
            <span className="text-rose-300">{t("heroTitle2")}</span>
          </h1>
          <p className="mt-6 max-w-md text-base leading-relaxed text-rose-50/70 sm:text-lg">
            {t("heroSubtitle")}
          </p>
        </div>

        <div className="relative z-10 mt-12 hidden items-center gap-7 text-sm text-rose-50/60 lg:flex">
          <span className="flex items-center gap-2"><LockKeyhole className="h-4 w-4 text-rose-300" /> {t("membersOnly")}</span>
          <span className="flex items-center gap-2"><UsersRound className="h-4 w-4 text-rose-300" /> {t("inviteOnly")}</span>
        </div>
      </section>

      <section className="flex min-h-[calc(100vh-320px)] items-center justify-center px-7 py-12 sm:px-12 lg:min-h-screen lg:px-16">
        <div className="w-full max-w-[400px]">
          <p className="mb-3 text-xs font-bold tracking-[0.25em] text-rose-300 uppercase">{t("welcomeBack")}</p>
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t("signInTitle")}</h2>
          <p className="mt-3 text-sm leading-relaxed text-stone-400">{t("signInSubtitle")}</p>

          {params.notice && (
            <p role="status" className="mt-7 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">
              {params.notice}
            </p>
          )}

          <div className="mt-9">
            <LoginForm redirectUrl={params.redirect || "/"} initialError={params.error} />
            <Link href="/forgot-password" className="mt-4 block text-right text-sm font-medium text-rose-300 hover:text-rose-200">
              {t("forgotPassword")}
            </Link>
          </div>

          <div className="mt-9 border-t border-white/10 pt-7">
            <p className="text-sm text-stone-400">{t("newToOtkr")}</p>
            <Link
              href="/register"
              className="mt-4 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-rose-300/50 px-5 font-semibold text-rose-200 transition hover:border-rose-200 hover:bg-rose-300/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-300"
            >
              {t("joinWithInvite")} <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
          <p className="mt-10 text-xs leading-relaxed text-stone-500">{t("inviteOnlyAdults")}</p>
          <div className="mt-6"><LanguageSwitcher /></div>
        </div>
      </section>
    </div>
  );
}
