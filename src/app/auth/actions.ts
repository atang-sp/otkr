"use server";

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

  const { data, error } = await supabase
    .from("invites")
    .select("id, used_by")
    .eq("code", normalizedCode)
    .maybeSingle();

  if (error) {
    console.error("[auth.validateInviteCode] query error:", error.message);
    return { valid: false, error: "Could not verify invite code. Please try again." };
  }

  if (!data) {
    return { valid: false, error: "Invite code not found." };
  }

  if (data.used_by) {
    return { valid: false, error: "This invite code has already been used." };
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

  // 1. 再次验证邀请码（防止并发抢用）
  const { data: invite, error: inviteError } = await supabase
    .from("invites")
    .select("id, created_by, used_by")
    .eq("code", code)
    .maybeSingle();

  if (inviteError || !invite) {
    return { error: "Invalid invite code." };
  }
  if (invite.used_by) {
    return { error: "This invite code has already been used." };
  }

  // 2. 检查用户名是否已被占用
  const { data: existingUser } = await supabase
    .from("profiles")
    .select("id")
    .eq("username", username)
    .maybeSingle();

  if (existingUser) {
    return { error: "Username is already taken." };
  }

  // 3. 创建 Supabase Auth 账号（携带 metadata 便于 trigger/profile 读取）
  const { data: authData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        username,
        invited_by: invite.created_by,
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

  const userId = authData.user.id;

  // 4. 更新 profile（trigger 已自动创建行，补充用户名和 invited_by）
  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      username,
      invited_by: invite.created_by,
    })
    .eq("id", userId);

  if (profileError) {
    console.error("[auth.register] profile update error:", profileError.message);
  }

  // 5. 标记邀请码为已使用
  const { error: inviteUpdateError } = await supabase
    .from("invites")
    .update({ used_by: userId, used_at: new Date().toISOString() })
    .eq("id", invite.id);

  if (inviteUpdateError) {
    console.error("[auth.register] invite update error:", inviteUpdateError.message);
  }

  // 若需要邮箱确认（session 为空）
  if (!authData.session) {
    redirect(
      `/login?notice=${encodeURIComponent("Account created! Please check your email to verify and sign in.")}`
    );
  }

  revalidatePath("/", "layout");
  redirect("/");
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
