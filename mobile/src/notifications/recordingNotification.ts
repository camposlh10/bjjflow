import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { t, tf, TranslationKey } from '../i18n';
import { elapsedMs, formatElapsed, Recording } from '../store/recordingStore';

/**
 * The "Gravando treino" notification: on the lock screen and in the shade while a
 * session is being recorded, so it's one tap away with the phone locked in the bag.
 * Android keeps it pinned (ongoing) until the recording is saved or discarded.
 *
 * It says when the session started (or, paused, how long it ran) instead of ticking:
 * a live clock there needs native code (Android chronometer / iOS Live Activity).
 */
export const RECORDING_NOTIFICATION_ID = 'bjjflow-recording';
const CHANNEL_ID = 'recording';

const supported = Platform.OS !== 'web';
let channelReady = false;
let permissionAsked = false;

async function allowed(askIfNeeded: boolean): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return true;
  // Starting a recording is a good moment to ask, once.
  if (askIfNeeded && !permissionAsked && current.status === 'undetermined' && current.canAskAgain) {
    permissionAsked = true;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.status === 'granted';
  }
  return false;
}

async function ensureChannel() {
  if (Platform.OS !== 'android' || channelReady) return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: t('record.channel'),
    // Shown, but silent: no sound or vibration each time it updates.
    importance: Notifications.AndroidImportance.LOW,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    showBadge: false,
  });
  channelReady = true;
}

function hhmm(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Shows or updates the notification for this recording (same id, so it replaces itself). */
export async function showRecordingNotification(recording: Recording, askIfNeeded = false): Promise<void> {
  if (!supported) return;
  try {
    if (!(await allowed(askIfNeeded))) return;
    await ensureChannel();
    const type = t(`checkin.type.${recording.sessionType}` as TranslationKey);
    const paused = recording.pausedAt != null;
    await Notifications.scheduleNotificationAsync({
      identifier: RECORDING_NOTIFICATION_ID,
      content: {
        title: paused ? t('record.notif.pausedTitle') : t('record.notif.title'),
        body: paused
          ? tf('record.notif.pausedBody', { type, time: formatElapsed(elapsedMs(recording)) })
          : tf('record.notif.body', { type, start: hhmm(recording.startedAt) }),
        sticky: true,
        autoDismiss: false,
        sound: false,
        data: { recording: true },
        ...(Platform.OS === 'android' ? { priority: Notifications.AndroidNotificationPriority.LOW } : {}),
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  } catch {
    // Notifications are a convenience here: the recording works without them.
  }
}

export async function clearRecordingNotification(): Promise<void> {
  if (!supported) return;
  try {
    await Notifications.dismissNotificationAsync(RECORDING_NOTIFICATION_ID);
  } catch {
    // Already gone.
  }
}

export function isRecordingNotification(n: Notifications.Notification): boolean {
  return n.request.identifier === RECORDING_NOTIFICATION_ID;
}
