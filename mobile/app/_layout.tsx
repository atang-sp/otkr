import { Drawer } from 'expo-router/drawer';
import { useRootNavigationState, useRouter, type Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { Platform, View, ActivityIndicator } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { extractNotificationRoute } from '@otkr/api';
import { supabase } from '../utils/supabase';
import { clearQueries } from '../utils/query-cache';
import { hydrateQueryCacheFromStorage, setupQueryCachePersistence } from '../utils/query-cache-storage';
import { clearCachedContentPreferences, hydrateContentPreferencesFromStorage } from '../utils/content-preferences-cache';
import { registerPushNotifications } from '../utils/push';
import { Session } from '@supabase/supabase-js';
import { colorScheme } from 'nativewind';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { AccountDrawerContent, AccountNavigationProvider } from '../components/AccountNavigation';
import { LanguageProvider } from "../components/Language";
import { ContentPreferencesProvider } from '../components/ContentPreferences';
import AgeGate from '../components/AgeGate';
import { hasConfirmedAge } from '../utils/age-gate';
import "../global.css";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  } as any),
});

export default function RootLayout() {
  const router = useRouter();
  const rootNavState = useRootNavigationState();
  const navReady = Boolean(rootNavState?.key);
  const [session, setSession] = useState<Session | null>(null);
  const [ageConfirmed, setAgeConfirmed] = useState<boolean | null>(null);
  const [initialized, setInitialized] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const readyRef = useRef(false);
  const pendingRouteRef = useRef<string | null>(null);
  const handledResponseIdsRef = useRef<Set<string>>(new Set());
  const lastUserIdRef = useRef<string | null | undefined>(undefined);

  const applySession = (next: Session | null) => {
    const nextUserId = next?.user.id ?? null;
    if (lastUserIdRef.current !== undefined && lastUserIdRef.current !== nextUserId) {
      // Never let one account read another account's cached pages or payloads.
      clearQueries();
      void clearCachedContentPreferences();
    }
    lastUserIdRef.current = nextUserId;
    setSession(next);
    setInitialized(true);
    if (next?.user && Platform.OS !== 'web') {
      void registerPushNotifications(next.user.id).catch((error) => console.warn('Push registration unavailable', error));
    }
  };

  useEffect(() => {
    sessionRef.current = session;
    readyRef.current = initialized && navReady;
    if (initialized && navReady && session && pendingRouteRef.current) {
      const target = pendingRouteRef.current;
      pendingRouteRef.current = null;
      router.push(target as Href);
    }
  }, [initialized, navReady, session, router]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let active = true;

    const handleNotificationResponse = (
      response: Notifications.NotificationResponse | null | undefined,
    ) => {
      if (!active || !response) return;
      const responseId = response.notification.request.identifier;
      if (handledResponseIdsRef.current.has(responseId)) return;
      const route = extractNotificationRoute(response.notification.request.content.data);
      if (!route) return;
      handledResponseIdsRef.current.add(responseId);

      if (readyRef.current && sessionRef.current) {
        router.push(route as Href);
      } else {
        pendingRouteRef.current = route;
      }
    };

    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        handleNotificationResponse(response);
      })
      .catch(() => {});

    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      handleNotificationResponse(response);
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [router]);

  useEffect(() => {
    colorScheme.set('dark');
    setupQueryCachePersistence();
    let cancelled = false;
    let hydrationDone = false;
    const finish = (session: Session | null) => {
      if (cancelled) return;
      hydrationDone = true;
      applySession(session);
    };
    void Promise.all([
      hydrateQueryCacheFromStorage().catch(() => {}),
      hydrateContentPreferencesFromStorage().catch(() => {}),
      hasConfirmedAge().catch(() => false),
    ])
      .then(async ([, , confirmed]) => {
        if (!cancelled) setAgeConfirmed(confirmed);
        return supabase.auth.getSession();
      })
      .then(({ data: { session } }) => finish(session))
      .catch(() => finish(null));

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (hydrationDone) applySession(session);
      }
    );

    return () => {
      cancelled = true;
      authListener.subscription.unsubscribe();
    };
  }, []);

  if (!initialized) {
    return (
      <View className="flex-1 justify-center items-center bg-background">
        <ActivityIndicator size="large" color="#a1a1aa" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <StatusBar style="light" />
      <AccountNavigationProvider session={session}>
      <ContentPreferencesProvider userId={session?.user.id}><LanguageProvider>
        {ageConfirmed ? <Drawer initialRouteName="(drawer)" drawerContent={(props) => <AccountDrawerContent {...props} />}
          screenOptions={{ headerShown: false, drawerType: 'front', drawerStyle: { backgroundColor: '#09090b', width: '85%', maxWidth: 360 } }}>
          <Drawer.Screen name="(drawer)" />
          <Drawer.Screen name="auth/callback" options={{ drawerItemStyle: { display: 'none' } }} />
          <Drawer.Screen name="index" options={{ drawerItemStyle: { display: 'none' } }} />
        </Drawer> : <AgeGate onConfirmed={() => setAgeConfirmed(true)} />}
      </LanguageProvider></ContentPreferencesProvider>
      </AccountNavigationProvider>
    </GestureHandlerRootView>
  );
}
