"use client";
import { useInterfaceText, useInterfaceError } from "@/hooks/use-interface-text";


import { use, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateInviteCode, register } from "@/app/auth/actions";
import { useTranslations } from "next-intl";

// 两步注册流程：
// Step 1 → 输入邀请码并验证
// Step 2 → 填写邮箱、用户名、密码

type Step = "invite" | "details";

export function RegisterForm({
  searchParams,
}: {
  searchParams: Promise<{ code?: string; redirect?: string }>;
}) {
  const ui = useInterfaceText();

  const params = use(searchParams);
  const t = useTranslations("Auth");
  const [step, setStep] = useState<Step>("invite");
  const [inviteCode, setInviteCode] = useState(params.code?.toUpperCase() ?? "");
  const errorText = useInterfaceError();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // ── Step 1: 验证邀请码 ──
  function handleValidateInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await validateInviteCode(inviteCode);
      if (!result.valid) {
        setError(result.error ?? t("invalidInvite"));
      } else {
        setStep("details");
      }
    });
  }

  // ── Step 2: 提交注册 ──
  function handleRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const formData = new FormData(e.currentTarget);
    formData.set("code", inviteCode);
    if (params.redirect) {
      formData.set("redirect", params.redirect);
    }

    startTransition(async () => {
      const result = await register(formData);
      if (result?.error) setError(result.error);
    });
  }

  // ────────── Step 1 UI ──────────
  if (step === "invite") {
    return (
      <form onSubmit={handleValidateInvite} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="invite-code">{t("inviteCodeLabel")}</Label>
          <Input
            id="invite-code"
            placeholder={t("inviteCodePlaceholder")}
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            maxLength={12}
            required
            className="font-mono tracking-widest text-center text-lg uppercase"
          />
          <p className="text-xs text-muted-foreground">
            {t("inviteOnlyHint")}
          </p>
        </div>

        {error && (
          <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-md">
            {errorText(error)}
          </p>
        )}

        <Button
          type="submit"
          className="w-full bg-rose-500 hover:bg-rose-600 text-white"
          disabled={isPending || inviteCode.length < 8}
        >
          {isPending ? t("checking") : t("verifyInviteCode")}
        </Button>
      </form>
    );
  }

  // ────────── Step 2 UI ──────────
  return (
    <form onSubmit={handleRegister} className="space-y-4">
      {/* 显示已验证的邀请码 */}
      <div className="flex items-center gap-2 text-sm bg-rose-500/10 border border-rose-500/20 text-rose-300 px-3 py-2 rounded-md">
        <span>✓</span>
        <span>
          {t("inviteCodeText")} <span className="font-mono font-bold">{inviteCode}</span> {t("verified")}
        </span>
        <button
          type="button"
          onClick={() => { setStep("invite"); setError(null); }}
          className="ml-auto text-xs underline text-muted-foreground hover:text-foreground"
        >
          {t("change")}
        </button>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="username">{t("username")}</Label>
        <Input
          id="username"
          name="username"
          placeholder={t("usernamePlaceholder")}
          required
          minLength={3}
          maxLength={30}
          pattern="^[a-zA-Z0-9_]+$"
          title={ui("Parity.usernameHint")}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="email">{t("email")}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder={t("emailPlaceholder")}
          required
          autoComplete="email"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">{t("password")}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          placeholder={t("passwordPlaceholder")}
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>

      {error && (
        <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-md">
          {errorText(error)}
        </p>
      )}

      <Button
        type="submit"
        className="w-full bg-rose-500 hover:bg-rose-600 text-white"
        disabled={isPending}
      >
        {isPending ? t("creatingAccount") : t("joinBtn")}
      </Button>

      <p className="text-xs text-muted-foreground text-center">
        {t("termsHint")}
      </p>
    </form>
  );
}
