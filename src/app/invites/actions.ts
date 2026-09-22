"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export async function generateInvite() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not logged in" };
  }

  // Check how many unused invites this user has
  const { count, error: countError } = await supabase
    .from("invites")
    .select("*", { count: "exact", head: true })
    .eq("created_by", user.id)
    .is("used_by", null);

  if (countError) {
    return { error: "Failed to check invite quota" };
  }

  // Limit to 3 unused invites at a time
  if (count !== null && count >= 3) {
    return { error: "You already have 3 unused invite codes. Please wait for them to be used." };
  }

  // We can call the generate_invite_code RPC if it exists, or just generate one here
  // The SQL schema has: CREATE OR REPLACE FUNCTION public.generate_invite_code() RETURNS TEXT
  // But wait, the table column `code` is what we need to set if we generate it here, OR
  // if it's default we can rely on it? The schema doesn't default it, we need to provide it or call the function.
  // Actually, we can just generate a random 8-char hex string in JS to be safe.
  const code = Math.random().toString(36).substring(2, 10).toUpperCase();

  const { error: insertError } = await supabase.from("invites").insert({
    code: code,
    created_by: user.id,
  });

  if (insertError) {
    console.error("Failed to generate invite:", insertError);
    return { error: "Failed to generate invite code" };
  }

  revalidatePath("/invites");
  return { success: true };
}
