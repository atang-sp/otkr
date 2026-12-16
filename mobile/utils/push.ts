import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { unregisterPushToken } from '@otkr/api';
import { supabase } from './supabase';

const TOKEN_STORAGE_PREFIX = 'otkr.pushToken.';
const pushRegistrationInFlight = new Map<string, Promise<void>>();
const cachedTokens = new Map<string, string>();

function storageKey(userId: string) {
  return TOKEN_STORAGE_PREFIX + userId;
}

async function registerPushNotificationsOnce(userId: string) {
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
  cachedTokens.set(userId, token);
  await AsyncStorage.setItem(storageKey(userId), token).catch(() => {});
}

export async function registerPushNotifications(userId: string) {
  // Auth events also fire on token refreshes; one in-flight attempt per user is enough.
  const pending = pushRegistrationInFlight.get(userId);
  if (pending) return pending;
  const attempt = registerPushNotificationsOnce(userId).finally(() => {
    if (pushRegistrationInFlight.get(userId) === attempt) pushRegistrationInFlight.delete(userId);
  });
  pushRegistrationInFlight.set(userId, attempt);
  return attempt;
}

export async function unregisterPushNotificationsForUser(userId: string) {
  const pending = pushRegistrationInFlight.get(userId);
  if (pending) {
    await Promise.race([pending.catch(() => undefined), new Promise(resolve => setTimeout(resolve, 1500))]);
  }
  let token = cachedTokens.get(userId) ?? null;
  if (!token) {
    try { token = await AsyncStorage.getItem(storageKey(userId)); } catch { token = null; }
  }
  if (!token) return;
  try {
    await unregisterPushToken(supabase, token);
    cachedTokens.delete(userId);
    await AsyncStorage.removeItem(storageKey(userId)).catch(() => {});
  } catch (error) {
    // Keep the cached token so a later sign-out can retry cleanup.
    console.warn('Push token cleanup unavailable', error);
  }
}
