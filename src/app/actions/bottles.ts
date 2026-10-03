"use server";

import { saveUserBottle } from "@otkr/api";
import { BusinessError } from '@otkr/api';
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
    .is("archived_at", null)
    .order("created_at", { ascending: false });

  if (error) {
    throw new BusinessError('database', 'Templates could not be loaded. Please retry.');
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

  const data = await saveUserBottle(supabase, user.id, templateId, answers, colorHex);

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
        *
      )
    `)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });

  if (error) {
    throw new BusinessError('database', 'Preferences could not be loaded. Please retry.');
  }
  return (data || []).flatMap(item => {
    const template = Array.isArray(item.bottle_templates) ? item.bottle_templates[0] : item.bottle_templates;
    return template ? [{ ...item, bottle_templates: template }] : [];
  });
}
