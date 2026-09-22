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

  // The database function serializes requests per user, so concurrent clicks
  // cannot bypass the three-unused-code quota.
  const { error } = await supabase.rpc("create_invite_code", {});

  if (error) {
    console.error("Failed to generate invite:", error);
    if (error.message.includes("unused invite")) {
      return {
        error: "You already have 3 unused invite codes. Please wait for one to be used.",
      };
    }
    if (error.message.includes("suspended")) {
      return { error: "This account has been suspended." };
    }
    return { error: "Failed to generate invite code" };
  }

  revalidatePath("/invites");
  return { success: true };
}
