"use client";

import { useRef, useState, useTransition } from "react";
import { useInterfaceText, useInterfaceError } from "@/hooks/use-interface-text";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { unblockUser } from "./actions";
import { ShieldCheck } from "lucide-react";

export interface BlockedUser {
  id: string;
  username: string;
  avatar_url: string | null;
  blocked_at: string;
}

interface BlockedUsersListProps {
  initialBlockedUsers: BlockedUser[];
  tNoBlockedUsers: string;
  tUnblock: string;
  tUnblocking: string;
}

export function BlockedUsersList({
  initialBlockedUsers,
  tNoBlockedUsers,
  tUnblock,
  tUnblocking,
}: BlockedUsersListProps) {
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>(initialBlockedUsers);
  const [isPending, startTransition] = useTransition();
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const ui = useInterfaceText();
  const errorText = useInterfaceError();

  const handleUnblock = (targetId: string) => {
    if (busy.current) return;
    busy.current = true;
    setError("");
    setUnblockingId(targetId);
    startTransition(async () => {
      try {
        const res = await unblockUser(targetId);
        if (res.error) setError(errorText(res.error));
        else if ('success' in res && res.success) setBlockedUsers((prev) => prev.filter((u) => u.id !== targetId));
        else setError(ui("Mobile.p31"));
      } catch (cause) { setError(errorText(cause)); }
      finally { busy.current = false; setUnblockingId(null); }
    });
  };

  if (blockedUsers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground border border-dashed border-border/60 rounded-xl bg-muted/10">
        <ShieldCheck className="w-8 h-8 text-emerald-500/80 mb-2" />
        <p className="text-sm">{tNoBlockedUsers}</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-border/50 border border-border/60 rounded-xl overflow-hidden bg-card">
      {error && <p role="alert" className="p-3 text-sm text-destructive">{error}</p>}
      {blockedUsers.map((user) => (
        <div
          key={user.id}
          className="flex items-center justify-between p-3.5 hover:bg-muted/30 transition"
        >
          <Link
            href={`/profile/${encodeURIComponent(user.username)}`}
            className="flex items-center gap-3 min-w-0 flex-1 hover:opacity-80 transition"
          >
            {user.avatar_url ? (
              <Image
                src={user.avatar_url}
                alt={user.username}
                width={40}
                height={40}
                className="w-10 h-10 rounded-full object-cover shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center font-bold shrink-0">
                {user.username.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="font-semibold text-sm truncate text-foreground">
                @{user.username}
              </p>
              <p className="text-xs text-muted-foreground">
                {new Date(user.blocked_at).toLocaleDateString()}
              </p>
            </div>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isPending}
            onClick={() => handleUnblock(user.id)}
            className="text-xs font-medium hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30 shrink-0"
          >
            {isPending && unblockingId === user.id ? tUnblocking : tUnblock}
          </Button>
        </div>
      ))}
    </div>
  );
}
