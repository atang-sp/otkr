
import { getInterfaceText } from "@/i18n/interface-text";
import { Link } from "@/i18n/routing";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RegisterForm } from "./register-form";
import { LanguageSwitcher } from "@/components/language-switcher";

import { getTranslations } from "next-intl/server";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; redirect?: string }>;
}) {
  const ui = await getInterfaceText();

  const t = await getTranslations("Auth");
  return (
    <div data-auth-screen className="min-h-screen flex items-center justify-center bg-[radial-gradient(circle_at_50%_0%,#38202c_0%,#100d11_55%)] px-4 py-10">
      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold">
            <span className="text-rose-400">OTK</span>r
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            {t("joinCommunity")}
          </p>
        </div>

        <Card className="border-border/40">
          <CardHeader>
            <CardTitle className="text-lg">{t("createAccount")}</CardTitle>
            <CardDescription>
              {t("inviteOnlyDesc")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <RegisterForm searchParams={searchParams} />
          </CardContent>
        </Card>

        <p className="text-center text-sm text-muted-foreground mt-4">
          {t("alreadyHaveAccount")}{" "}
          <Link
            href="/login"
            className="text-rose-400 hover:text-rose-300 underline underline-offset-4"
          >
            {t("signIn")}
          </Link>
        </p>
        <div className="mt-8"><LanguageSwitcher /></div>
      </div>
    </div>
  );
}
