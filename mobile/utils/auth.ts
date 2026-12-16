import { supabase } from './supabase';

/** Unregister this device's push token while the session can still authorize it, then sign out. */
export async function signOutAccount() {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user?.id;
  if (userId) {
    try {
      const { unregisterPushNotificationsForUser } = await import('./push');
      await Promise.race([
        unregisterPushNotificationsForUser(userId),
        new Promise(resolve => setTimeout(resolve, 4000)),
      ]);
    } catch { /* Push cleanup is best effort; never block sign-out. */ }
  }
  return supabase.auth.signOut();
}
