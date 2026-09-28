import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";

export function useUser({ redirectTo = "", redirectIfFound = false } = {}) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let mounted = true;

    async function getUser() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!mounted) return;

      setUser(user);
      setLoading(false);

      if (redirectTo) {
        if (
          (redirectTo && !redirectIfFound && !user) ||
          (redirectIfFound && user)
        ) {
          router.push(redirectTo);
        }
      }
    }

    getUser();
    
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (!mounted) return;
        const currentUser = session?.user ?? null;
        setUser(currentUser);
        setLoading(false);

        if (redirectTo) {
          if (
            (redirectTo && !redirectIfFound && !currentUser) ||
            (redirectIfFound && currentUser)
          ) {
            router.push(redirectTo);
          }
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [redirectTo, redirectIfFound, router]);

  return { user, loading };
}
