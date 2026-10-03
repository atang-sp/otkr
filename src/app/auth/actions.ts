"use server";

import { validatePasswordChange } from "@otkr/api";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function getSafeInternalPath(path: string | null | undefined): string {
  if (!path) return "/";
  const trimmed = path.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
    return trimmed;
  }
  return "/";
}

// ─────────────────────────────────────────────
// 登录
// ─────────────────────────────────────────────
export async function login(formData: FormData) {
  try {
    const supabase = await createClient();

    const email = String(formData.get("email") || "").trim().toLowerCase();
    const password = String(formData.get("password") || "");
    const redirectTo = getSafeInternalPath(formData.get("redirect") as string);

    if (!email || !password) {
      return { error: "Please enter both email and password." };
    }

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      console.error("[auth.login] signInWithPassword error:", error.message, error.status);
      const msg = (error.message || "").toLowerCase();
      if (msg.includes("invalid login credentials")) {
        return { error: "Incorrect email or password. Please try again." };
      }
      if (msg.includes("email not confirmed")) {
        return { error: "Email has not been confirmed yet. Please check your inbox." };
      }
      if (
        !error.message ||
        error.message === "<none>" ||
        error.status === 0 ||
        (error.status && error.status >= 500)
      ) {
        return {
          error: "Network connection to authentication service timed out. Please try again.",
        };
      }
      return { error: error.message };
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_banned")
        .eq("id", user.id)
        .maybeSingle();
      if (profile?.is_banned) {
        await supabase.auth.signOut();
        return { error: "This account has been suspended." };
      }
    }

    revalidatePath("/", "layout");
    redirect(redirectTo);
  } catch (err: unknown) {
    if (
      err &&
      typeof err === "object" &&
      "digest" in err &&
      String((err as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
    ) {
      throw err;
    }
    console.error("[auth.login] unexpected error:", err);
    return { error: "Login failed due to a network issue. Please try again." };
  }
}

export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return { error: "Please enter a valid email address." };
  }

  const supabase = await createClient();
  const siteOrigin = process.env.NODE_ENV === "production"
    ? "https://otkr.vercel.app"
    : "http://localhost:3000";
  const redirectTo = `${siteOrigin}/auth/callback?next=/reset-password`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });

  if (error) {
    console.error("[auth.requestPasswordReset] error:", error.message, error.status);
    if (error.status === 429) {
      return { error: "Too many requests. Please wait a little before trying again." };
    }
    return { error: "Could not send the reset email. Please try again later." };
  }

  return { success: true };
}

export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") || "");
  const confirmation = String(formData.get("confirmation") || "");

  try { validatePasswordChange(password,confirmation); }
  catch (error) { return {error:error instanceof Error ? error.message : 'Invalid password.'}; }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Your reset link has expired. Please request a new one." };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    console.error("[auth.updatePassword] error:", error.message, error.status);
    return { error: "Could not update your password. Please try again." };
  }

  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect(`/login?notice=${encodeURIComponent("Password updated. Sign in with your new password.")}`);
}

// ─────────────────────────────────────────────
// 验证邀请码（第一步）
// ─────────────────────────────────────────────
export async function validateInviteCode(
  code: string
): Promise<{ valid: boolean; error?: string }> {
  const normalizedCode = String(code || "").trim().toUpperCase();

  if (!normalizedCode || normalizedCode.length < 6) {
    return { valid: false, error: "Please enter a valid invite code." };
  }

  const supabase = await createClient();

  const { data, error } = await supabase.rpc("check_invite_code", {
    code_input: normalizedCode,
  });

  if (error) {
    console.error("[auth.validateInviteCode] query error:", error.message);
    return { valid: false, error: "Could not verify invite code. Please try again." };
  }

  if (!data) {
    return { valid: false, error: "Invite code is invalid or has already been used." };
  }

  return { valid: true };
}

// ─────────────────────────────────────────────
// 注册（第二步：邀请码 + 账号信息）
// ─────────────────────────────────────────────
export async function register(formData: FormData) {
  const supabase = await createClient();

  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const username = String(formData.get("username") || "").trim();
  const code = String(formData.get("code") || "").trim().toUpperCase();
  const redirectTo = getSafeInternalPath(formData.get("redirect") as string);

  if (!code) {
    return { error: "Invite code is required." };
  }
  if (!username) {
    return { error: "Username is required." };
  }
  if (!/^[a-zA-Z0-9_]{3,30}$/.test(username)) {
    return {
      error: "Username must be 3-30 characters (letters, numbers, and underscores only).",
    };
  }
  if (!email || !email.includes("@")) {
    return { error: "Please provide a valid email address." };
  }
  if (!password || password.length < 8) {
    return { error: "Password must be at least 8 characters long." };
  }

  // 1. 快速校验用户输入；真正的并发校验和核销在数据库触发器内完成。
  const { data: isInviteValid, error: inviteError } = await supabase.rpc(
    "check_invite_code",
    { code_input: code }
  );

  if (inviteError || !isInviteValid) {
    return { error: "Invite code is invalid or has already been used." };
  }

  // 2. 检查用户名是否已被占用
  const { data: usernameAvailable, error: usernameError } = await supabase.rpc(
    "is_username_available",
    { candidate: username }
  );

  if (usernameError) {
    console.error("[auth.register] username check error:", usernameError.message);
    return { error: "Could not check username availability. Please try again." };
  }
  if (!usernameAvailable) {
    return { error: "Username is already taken." };
  }

  // 3. 创建 Supabase Auth 账号（携带 metadata 便于 trigger/profile 读取）
  const { data: authData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        username,
        invite_code: code,
      },
    },
  });

  if (signUpError || !authData.user) {
    console.error("[auth.register] signUp error:", signUpError?.message);
    return { error: signUpError?.message ?? "Sign up failed." };
  }

  // Supabase 机制：当邮箱已存在时，signUp 不会报错，而是返回 identities 为空数组
  if (Array.isArray(authData.user.identities) && authData.user.identities.length === 0) {
    return {
      error: "This email address is already registered. Please sign in directly.",
    };
  }

  // 由于数据库配置了 handle_new_user 触发器，
  // user 在 auth.users 表中创建后，将由触发器自动：
  // 1. 创建 public.profiles 行 (包含 username, invited_by)
  // 2. 将 public.invites 表中对应的 invite_code 标记为已使用
  // 我们不需要在此处重复调用 update。

  // 若需要邮箱确认（session 为空）
  if (!authData.session) {
    redirect(
      `/login?notice=${encodeURIComponent("Account created! Please check your email to verify and sign in.")}&redirect=${encodeURIComponent(redirectTo)}`
    );
  }

  revalidatePath("/", "layout");
  redirect(redirectTo);
}

// ─────────────────────────────────────────────
// 登出
// ─────────────────────────────────────────────
export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}
