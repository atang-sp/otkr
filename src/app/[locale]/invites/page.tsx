import { redirect } from "next/navigation";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { GenerateInviteButton } from "./generate-invite-button";
import type { Invite, Profile } from "@/lib/supabase/types";
import { Ticket, GitMerge, ShieldAlert } from "lucide-react";

export const dynamic = "force-dynamic";

type RelatedProfile = Pick<Profile, "username" | "avatar_url">;
type ProfileWithInviter = Profile & {
  invited_by_profile: RelatedProfile | RelatedProfile[] | null;
};
type InviteWithUser = Invite & {
  used_by_profile: RelatedProfile | RelatedProfile[] | null;
};

function firstRelated<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function InvitesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?redirect=/invites");
  }

  // Get current user profile to see who invited them
  const { data: rawProfile } = await supabase
    .from("profiles")
    .select("*, invited_by_profile:profiles!invited_by(username, avatar_url)")
    .eq("id", user.id)
    .single();

  const profileData = rawProfile as unknown as ProfileWithInviter | null;
  const profile = profileData
    ? {
        ...profileData,
        invited_by_profile: firstRelated(profileData.invited_by_profile),
      }
    : null;

  // Get invites created by current user
  const { data: rawInvites } = await supabase
    .from("invites")
    .select("*, used_by_profile:profiles!used_by(username, avatar_url)")
    .eq("created_by", user.id)
    .order("created_at", { ascending: false });

  const inviteRows = (rawInvites || []) as unknown as InviteWithUser[];
  const invites = inviteRows.map((invite) => ({
    ...invite,
    used_by_profile: firstRelated(invite.used_by_profile),
  }));

  const unusedInvites = invites.filter((i) => !i.used_by);
  const usedInvites = invites.filter((i) => i.used_by);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
          <Ticket className="w-6 h-6 text-rose-500" />
          Invites & Bloodline
        </h1>
        <p className="text-sm text-muted-foreground mt-1 mb-4">
          Manage your invite codes and view your community tree.
        </p>
        <div className="bg-rose-500/10 border border-rose-500/20 rounded-lg p-4 mb-4">
          <h3 className="text-sm font-bold text-rose-500 mb-1 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" />
            The Ultimate Filter: Guilt By Association
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Invite codes are intentionally scarce. Our &quot;Guilt by Association&quot; mechanism is not a punishment, but our ultimate weapon to maintain a high-quality, safe environment free of harassment and voyeurism. The people you invite represent your taste—we only welcome genuine like-minded individuals who respect the community rules. If your invitee is banned for violations, your account will be suspended as well. Choose wisely.
          </p>
        </div>
      </div>

      <div className="grid gap-8 md:grid-cols-2">
        {/* Left Column: My Invites */}
        <div className="space-y-6">
          <div className="bg-card border border-border/50 rounded-xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-6">
              <div>
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <Ticket className="w-5 h-5 text-muted-foreground" />
                  Your Invite Codes
                </h2>
                <p className="text-xs text-muted-foreground mt-1">
                  Early Access constraint: You can have up to 2 unused codes at a time. Each code is precious.
                </p>
              </div>
              <GenerateInviteButton disabled={unusedInvites.length >= 2} />
            </div>

            {unusedInvites.length > 0 ? (
              <div className="space-y-3">
                {unusedInvites.map((invite) => (
                  <div
                    key={invite.id}
                    className="flex items-center justify-between bg-muted/30 border border-border/50 rounded-lg p-3"
                  >
                    <code className="text-lg font-mono font-bold text-foreground tracking-widest">
                      {invite.code}
                    </code>
                    <span className="text-[10px] uppercase font-bold tracking-wider text-green-500 bg-green-500/10 px-2 py-1 rounded">
                      Available
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-sm text-center py-6 text-muted-foreground bg-muted/20 rounded-lg border border-dashed border-border/50">
                No unused invite codes.
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Bloodline Tree */}
        <div className="space-y-6">
          <div className="bg-card border border-border/50 rounded-xl p-6 shadow-sm">
            <h2 className="text-lg font-semibold flex items-center gap-2 mb-6">
              <GitMerge className="w-5 h-5 text-muted-foreground" />
              Community Bloodline
            </h2>

            {/* Who invited me */}
            <div className="mb-8 relative">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Invited By
              </h3>
              {profile?.invited_by_profile ? (
                <Link
                  href={`/profile/${profile.invited_by_profile.username}`}
                  className="flex items-center gap-3 p-3 rounded-lg hover:bg-muted/50 transition-colors border border-transparent hover:border-border/50"
                >
                  {profile.invited_by_profile.avatar_url ? (
                    <Image
                      src={profile.invited_by_profile.avatar_url}
                      alt={profile.invited_by_profile.username}
                      width={40}
                      height={40}
                      className="w-10 h-10 rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold">
                      {profile.invited_by_profile.username.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="font-medium">
                      {profile.invited_by_profile.username}
                    </div>
                  </div>
                </Link>
              ) : (
                <div className="text-sm text-muted-foreground p-3">
                  You are a seed user (Genesis).
                </div>
              )}

              {/* Connecting line */}
              <div className="absolute left-8 -bottom-4 h-4 w-px bg-border/80"></div>
            </div>

            {/* Me */}
            <div className="mb-8 relative ml-4">
              <div className="flex items-center gap-3 p-3 bg-muted/30 rounded-lg border border-border/50 shadow-sm">
                {profile?.avatar_url ? (
                  <Image
                    src={profile.avatar_url}
                    alt={profile.username}
                    width={40}
                    height={40}
                    className="w-10 h-10 rounded-full object-cover ring-2 ring-rose-500/30"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold ring-2 ring-rose-500/30">
                    {profile?.username.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="font-bold text-foreground">You</div>
              </div>
              {/* Connecting line */}
              {usedInvites.length > 0 && (
                <div className="absolute left-8 -bottom-4 h-4 w-px bg-border/80"></div>
              )}
            </div>

            {/* Users I invited */}
            <div className="ml-8 relative">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                Users You Invited
              </h3>
              {usedInvites.length > 0 ? (
                <div className="space-y-2 relative">
                  {/* Vertical line connecting children */}
                  <div className="absolute left-[19px] top-0 bottom-6 w-px bg-border/80 -z-10"></div>
                  
                  {usedInvites.map((invite) => (
                    <div key={invite.id} className="relative flex items-center gap-3">
                      {/* Horizontal branch */}
                      <div className="w-4 h-px bg-border/80"></div>
                      
                      {invite.used_by_profile ? (
                        <Link
                          href={`/profile/${invite.used_by_profile.username}`}
                          className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/50 transition-colors flex-1 border border-transparent hover:border-border/50"
                        >
                          {invite.used_by_profile.avatar_url ? (
                            <Image
                              src={invite.used_by_profile.avatar_url}
                              alt={invite.used_by_profile.username}
                              width={32}
                              height={32}
                              className="w-8 h-8 rounded-full object-cover"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-full bg-rose-500/20 text-rose-300 flex items-center justify-center font-bold text-xs">
                              {invite.used_by_profile.username.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div className="font-medium text-sm">
                            {invite.used_by_profile.username}
                          </div>
                        </Link>
                      ) : (
                        <div className="text-sm text-muted-foreground p-2">
                          Unknown User
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground p-3 border border-dashed border-border/50 rounded-lg">
                  You haven&apos;t invited anyone yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
