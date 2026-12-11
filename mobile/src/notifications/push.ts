import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { api } from '../api/client';
import { isRecordingNotification } from './recordingNotification';

/**
 * Phone notifications: asking permission, registering this phone with the
 * server so it can push to it, and unregistering on sign-out.
 *
 * The system prompt is only shown after the member says yes to our own soft
 * ask (PushPrompt), at a moment the value is obvious: right after they log a
 * training. Once allowed, the phone re-registers silently on each launch,
 * since the token can change.
 */

const ASKED_AT_KEY = 'bjjflow.push.askedAt';
/** After "Agora não", ask again no sooner than this. */
const ASK_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

let registeredToken: string | null = null;

/** Real phones only: the web build and simulators can't receive remote push. */
export const pushSupported = Platform.OS !== 'web' && Device.isDevice;

if (Platform.OS !== 'web') {
  // While the app is open, still show the banner (the in-app pop-ups cover challenges).
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => ({
      // The recording notification is for the lock screen: no banner over the app.
      shouldShowBanner: !isRecordingNotification(notification),
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

async function register(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'BJJ Flow',
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
  if (!token) return false;
  await api.post('/users/me/push-tokens', { token, platform: Platform.OS });
  registeredToken = token;
  return true;
}

/** Registers this phone if notifications are already allowed. Never shows a prompt. */
export async function registerIfAllowed(): Promise<void> {
  if (!pushSupported) return;
  try {
    const { status } = await Notifications.getPermissionsAsync();
    if (status === 'granted') await register();
  } catch {
    // Offline or no credentials yet: try again next launch.
  }
}

/** Whether to show our own "turn on notifications?" card now. */
export async function shouldOfferPrompt(): Promise<boolean> {
  if (!pushSupported) return false;
  const { status, canAskAgain } = await Notifications.getPermissionsAsync();
  if (status !== 'undetermined' || !canAskAgain) return false;
  const askedAt = Number(await AsyncStorage.getItem(ASKED_AT_KEY));
  return !askedAt || Date.now() - askedAt > ASK_AGAIN_AFTER_MS;
}

/** "Not now": don't offer again for a while. */
export async function postponePrompt(): Promise<void> {
  await AsyncStorage.setItem(ASKED_AT_KEY, String(Date.now()));
}

/** Shows the system prompt and registers the phone if allowed. */
export async function requestAndRegister(): Promise<boolean> {
  await postponePrompt();
  if (!pushSupported) return false;
  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== 'granted') return false;
  try {
    return await register();
  } catch {
    return false;
  }
}

/** On sign-out: stop pushing to this phone for this account. */
export async function unregisterPush(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  try {
    await api.post('/users/me/push-tokens/remove', { token });
  } catch {
    // Offline sign-out: the server drops the token when Expo reports it unused.
  }
}

/** The in-app place a tapped notification points to (see PushDispatcher on the server). */
export function linkOf(response: Notifications.NotificationResponse | null): string | null {
  const data = response?.notification.request.content.data as { link?: unknown } | undefined;
  return typeof data?.link === 'string' ? data.link : null;
}
