import * as Notifications from 'expo-notifications';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n';
import { openLink } from '../navigation/navigationRef';
import {
  linkOf,
  postponePrompt,
  registerIfAllowed,
  requestAndRegister,
  shouldOfferPrompt,
} from '../notifications/push';
import { isRecordingNotification } from '../notifications/recordingNotification';
import { useRatingBurst } from '../store/ratingBurstStore';
import { useRecording } from '../store/recordingStore';
import { makeStyles, palette } from '../theme/theme';
import Icon from './Icon';
import SafeFade from './SafeFade';

/**
 * Connects the signed-in app to phone notifications:
 * - re-registers this phone on launch when notifications are allowed;
 * - opens the right screen when a notification is tapped (also from a cold start);
 * - right after a training is logged (the "+5" card closing), offers to turn
 *   notifications on with a short explanation before the system prompt.
 */
export default function PushBridge() {
  const insets = useSafeAreaInsets();
  const [offer, setOffer] = useState(false);
  const burstVisible = useRatingBurst((s) => s.visible);
  const wasVisible = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void registerIfAllowed();
    // The "Gravando treino" notification opens the recorder; others open their link.
    const handle = (response: Notifications.NotificationResponse) => {
      if (isRecordingNotification(response.notification)) {
        if (useRecording.getState().recording) useRecording.getState().openScreen();
        return;
      }
      openLink(linkOf(response));
    };
    // Opened by tapping a notification while the app was closed.
    void Notifications.getLastNotificationResponseAsync().then((response) => {
      if (response) setTimeout(() => handle(response), 600);
    });
    const sub = Notifications.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  }, []);

  // The moment after a logged training: the best time to ask.
  useEffect(() => {
    if (wasVisible.current && !burstVisible) {
      void shouldOfferPrompt().then(setOffer);
    }
    wasVisible.current = burstVisible;
  }, [burstVisible]);

  if (!offer) return null;

  const later = () => {
    setOffer(false);
    void postponePrompt();
  };
  const allow = () => {
    setOffer(false);
    void requestAndRegister();
  };

  return (
    <SafeFade offsetY={30} duration={280} style={[styles.wrap, { bottom: insets.bottom + 86 }]} pointerEvents="box-none">
      <View style={styles.card} accessibilityRole="alert">
        <View style={styles.head}>
          <View style={styles.icon}>
            <Icon name="bell-outline" size={22} color={palette.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t('push.prompt.title')}</Text>
            <Text style={styles.body}>{t('push.prompt.body')}</Text>
          </View>
        </View>
        <View style={styles.buttons}>
          <Pressable style={({ pressed }) => [styles.later, pressed && { opacity: 0.8 }]} onPress={later} accessibilityRole="button">
            <Text style={styles.laterText}>{t('push.prompt.later')}</Text>
          </Pressable>
          <Pressable style={({ pressed }) => [styles.allow, pressed && { opacity: 0.85 }]} onPress={allow} accessibilityRole="button">
            <Text style={styles.allowText}>{t('push.prompt.allow')}</Text>
          </Pressable>
        </View>
      </View>
    </SafeFade>
  );
}

const styles = makeStyles(() => ({
  wrap: { position: 'absolute', left: 12, right: 12, zIndex: 1050, elevation: 12 },
  card: {
    backgroundColor: palette.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: palette.surfaceVariant,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  head: { flexDirection: 'row', gap: 12 },
  icon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: palette.primary + '22',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: palette.textPrimary, fontSize: 16, fontWeight: '800' },
  body: { color: palette.textSecondary, fontSize: 13, lineHeight: 18, marginTop: 3 },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 14 },
  later: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: palette.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  laterText: { color: palette.textPrimary, fontSize: 14, fontWeight: '700' },
  allow: { flex: 1.4, height: 44, borderRadius: 12, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center' },
  allowText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
}));
