"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { failure, replaceTagPreferences, unblockUser as unblockAccount } from "@otkr/api";

export async function updateSettings(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Unauthorized" };
  }

  try {
    await replaceTagPreferences(supabase, String(formData.get("muted_tags") || ""), String(formData.get("blurred_tags") || ""));
  } catch (error) {
    return failure(error);
  }

  revalidatePath("/");
  revalidatePath("/following");
  revalidatePath("/settings");

  return { success: true };
}

export async function unblockUser(targetId: string) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Unauthorized" };
  }

  try { await unblockAccount(supabase, user.id, targetId); }
  catch (error) { return failure(error); }

  revalidatePath("/settings");
  revalidatePath("/following");
  revalidatePath("/profile/[username]", "page");

  return { success: true };
}
