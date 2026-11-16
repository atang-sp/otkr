import { Drawer } from 'expo-router/drawer';
import * as Notifications from 'expo-notifications';
import { Platform, View, ActivityIndicator } from 'react-native';
import { useEffect, useState } from 'react';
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
  
  const token = (await Notifications.getExpoPushTokenAsync()).data;
  await Promise.all([
    supabase.from('profiles').update({ push_token: token }).eq('id', userId),
    supabase.from('push_tokens').upsert({ user_id: userId, token, platform: 'expo' }, { onConflict: 'user_id,token' }),
  ]);
}

export default function RootLayout() {
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);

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
