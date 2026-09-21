"use client";

import { use, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { validateInviteCode, register } from "@/app/auth/actions";

// 两步注册流程：
// Step 1 → 输入邀请码并验证
// Step 2 → 填写邮箱、用户名、密码

type Step = "invite" | "details";

export function RegisterForm({
  searchParams,
}: {
  searchParams: Promise<{ code?: string }>;
}) {
  const params = use(searchParams);
  const [step, setStep] = useState<Step>(params.code ? "details" : "invite");
  const [inviteCode, setInviteCode] = useState(params.code?.toUpperCase() ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // ── Step 1: 验证邀请码 ──
  function handleValidateInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const result = await validateInviteCode(inviteCode);
      if (!result.valid) {
        setError(result.error ?? "Invalid invite code.");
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
          <Label htmlFor="invite-code">Invite Code</Label>
          <Input
            id="invite-code"
            placeholder="e.g. A3F9B2DC"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
            maxLength={8}
            required
            className="font-mono tracking-widest text-center text-lg uppercase"
          />
          <p className="text-xs text-muted-foreground">
            OTKr is invite-only. Ask a member for an invite code.
          </p>
        </div>

        {error && (
          <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-md">
            {error}
          </p>
        )}

        <Button
          type="submit"
          className="w-full bg-rose-500 hover:bg-rose-600 text-white"
          disabled={isPending || inviteCode.length < 8}
        >
          {isPending ? "Checking…" : "Verify Invite Code →"}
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
          Invite code <span className="font-mono font-bold">{inviteCode}</span> verified
        </span>
        <button
          type="button"
          onClick={() => { setStep("invite"); setError(null); }}
          className="ml-auto text-xs underline text-muted-foreground hover:text-foreground"
        >
          Change
        </button>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="username">Username</Label>
        <Input
          id="username"
          name="username"
          placeholder="your_handle"
          required
          minLength={3}
          maxLength={30}
          pattern="^[a-zA-Z0-9_]+$"
          title="Letters, numbers, and underscores only"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          placeholder="you@example.com"
          required
          autoComplete="email"
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          placeholder="Min. 8 characters"
          required
          minLength={8}
          autoComplete="new-password"
        />
      </div>

      {error && (
        <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded-md">
          {error}
        </p>
      )}

      <Button
        type="submit"
        className="w-full bg-rose-500 hover:bg-rose-600 text-white"
        disabled={isPending}
      >
        {isPending ? "Creating account…" : "Join OTKr"}
      </Button>

      <p className="text-xs text-muted-foreground text-center">
        By joining, you agree to keep this community private and consent-focused.
      </p>
    </form>
  );
}
