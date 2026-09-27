"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

/**
 * 获取所有的预设模板和自定义模板
 */
export async function getBottleTemplates() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("bottle_templates")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Error fetching templates:", error);
    return [];
  }
  return data;
}

/**
 * 保存用户的瓶子涂色结果
 */
export async function saveUserBottleAnswers(
  templateId: string,
  answers: Record<string, number>,
  colorHex: string
) {
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error("Unauthorized");
  }

  const { data, error } = await supabase
    .from("user_bottles")
    .upsert({
      user_id: user.id,
      template_id: templateId,
      answers,
      color_hex: colorHex,
      updated_at: new Date().toISOString(),
    }, {
      onConflict: "user_id, template_id"
    })
    .select()
    .single();

  if (error) {
    console.error("Error saving user bottle:", error);
    throw new Error("Failed to save bottle answers");
  }

  // 刷新可能展示这个数据的路径
  revalidatePath("/bottles");
  revalidatePath("/profile/[username]", "page");
  revalidatePath("/", "layout");

  return data;
}

/**
 * 获取某个用户填过的所有瓶子
 */
export async function getUserBottles(userId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("user_bottles")
    .select(`
      *,
      bottle_templates (
        title,
        description,
        sections
      )
    `)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("Error fetching user bottles:", error);
    return [];
  }
  return data;
}
