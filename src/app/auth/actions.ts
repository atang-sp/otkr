"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

// ─────────────────────────────────────────────
// 登录
// ─────────────────────────────────────────────
export async function login(formData: FormData) {
  const supabase = await createClient();

  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: error.message };
  }

  revalidatePath("/", "layout");
  redirect("/");
}

// ─────────────────────────────────────────────
// 验证邀请码（第一步）
// ─────────────────────────────────────────────
export async function validateInviteCode(
  code: string
): Promise<{ valid: boolean; error?: string }> {
  const supabase = await createClient();

  const { data, error } = await supabase
    .from("invites")
    .select("id, used_by")
    .eq("code", code.toUpperCase().trim())
    .single();

  if (error || !data) {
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

  const email    = formData.get("email")    as string;
  const password = formData.get("password") as string;
  const username = formData.get("username") as string;
  const code     = formData.get("code")     as string;

  // 1. 再次验证邀请码（防止并发抢用）
  const { data: invite, error: inviteError } = await supabase
    .from("invites")
    .select("id, created_by, used_by")
    .eq("code", code.toUpperCase().trim())
    .single();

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
    .eq("username", username.trim())
    .single();

  if (existingUser) {
    return { error: "Username is already taken." };
  }

  // 3. 创建 Supabase Auth 账号
  const { data: authData, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
  });

  if (signUpError || !authData.user) {
    return { error: signUpError?.message ?? "Sign up failed." };
  }

  const userId = authData.user.id;

  // 4. 更新 profile（trigger 已自动创建行，这里补充用户名和 invited_by）
  await supabase
    .from("profiles")
    .update({
      username: username.trim(),
      invited_by: invite.created_by,
    })
    .eq("id", userId);

  // 5. 标记邀请码为已使用
  await supabase
    .from("invites")
    .update({ used_by: userId, used_at: new Date().toISOString() })
    .eq("id", invite.id);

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
