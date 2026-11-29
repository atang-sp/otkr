import { Drawer } from 'expo-router/drawer';
import { useRootNavigationState, useRouter, type Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { Platform, View, ActivityIndicator } from 'react-native';
import { useEffect, useRef, useState } from 'react';
import { extractNotificationRoute } from '@otkr/api';
import { supabase } from '../utils/supabase';
import { Session } from '@supabase/supabase-js';
import { colorScheme } from 'nativewind';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import { AccountDrawerContent, AccountNavigationProvider } from '../components/AccountNavigation';
import { LanguageProvider } from "../components/Language";
import { ContentPreferencesProvider } from '../components/ContentPreferences';
import "../global.css";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  } as any),
});

async function registerPushNotifications(userId: string) {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') return;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  const token = (await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined)).data;
  await Promise.all([
    supabase.from('profiles').update({ push_token: token }).eq('id', userId),
    supabase.from('push_tokens').upsert({ user_id: userId, token, platform: 'expo' }, { onConflict: 'user_id,token' }),
  ]);
}

export default function RootLayout() {
  const router = useRouter();
  const rootNavState = useRootNavigationState();
  const navReady = Boolean(rootNavState?.key);
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);
  const sessionRef = useRef<Session | null>(null);
  const readyRef = useRef(false);
  const pendingRouteRef = useRef<string | null>(null);
  const handledResponseIdsRef = useRef<Set<string>>(new Set());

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

    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setInitialized(true);
      if (session?.user && Platform.OS !== 'web') {
        void registerPushNotifications(session.user.id).catch((error) => console.warn('Push registration unavailable', error));
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        setSession(session);
        setInitialized(true);
        if (session?.user && Platform.OS !== 'web') {
          void registerPushNotifications(session.user.id).catch((error) => console.warn('Push registration unavailable', error));
        }
      }
    );

    return () => {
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
        <Drawer initialRouteName="(drawer)" drawerContent={(props) => <AccountDrawerContent {...props} />}
          screenOptions={{ headerShown: false, drawerType: 'front', drawerStyle: { backgroundColor: '#09090b', width: '85%', maxWidth: 360 } }}>
          <Drawer.Screen name="(drawer)" />
          <Drawer.Screen name="auth/callback" options={{ drawerItemStyle: { display: 'none' } }} />
          <Drawer.Screen name="index" options={{ drawerItemStyle: { display: 'none' } }} />
        </Drawer>
      </LanguageProvider></ContentPreferencesProvider>
      </AccountNavigationProvider>
    </GestureHandlerRootView>
  );
}
