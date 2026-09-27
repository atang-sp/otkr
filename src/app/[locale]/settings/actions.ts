"use server";

import { createClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function updateSettings(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Unauthorized" };
  }

  const mutedTagsStr = formData.get("muted_tags") as string;
  const muted_tags = mutedTagsStr
    ? Array.from(new Set(mutedTagsStr.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)))
    : [];
    
  const blurredTagsStr = formData.get("blurred_tags") as string;
  const blurred_tags = blurredTagsStr
    ? Array.from(new Set(blurredTagsStr.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean)))
    : [];

  // Delete existing preferences
  const { error: deleteError } = await supabase
    .from("user_tag_prefs")
    .delete()
    .eq("user_id", user.id);
    
  if (deleteError) {
    console.error("Error clearing settings:", deleteError);
    return { error: "Failed to update settings" };
  }
  
  // Insert new preferences
  const inserts = [];
  for (const tag of muted_tags) {
    inserts.push({ user_id: user.id, tag, action: 'mute' as const });
  }
  for (const tag of blurred_tags) {
    // If a tag is both muted and blurred, mute takes precedence (or we just ignore blur)
    if (!muted_tags.includes(tag)) {
       inserts.push({ user_id: user.id, tag, action: 'blur' as const });
    }
  }

  if (inserts.length > 0) {
    const { error: insertError } = await supabase
      .from("user_tag_prefs")
      .insert(inserts);

    if (insertError) {
      console.error("Error inserting settings:", insertError);
      return { error: "Failed to update settings" };
    }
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

  const { error } = await supabase
    .from("blocks")
    .delete()
    .eq("blocker_id", user.id)
    .eq("blocked_id", targetId);

  if (error) {
    console.error("Error unblocking user:", error);
    return { error: "Failed to unblock user" };
  }

  revalidatePath("/settings");
  revalidatePath("/following");
  revalidatePath("/profile/[username]", "page");

  return { success: true };
}

