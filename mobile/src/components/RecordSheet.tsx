import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n';
import { useCheckInSheet } from '../store/checkInSheetStore';
import { elapsedMs, formatElapsed, useRecording } from '../store/recordingStore';
import { makeStyles, palette } from '../theme/theme';
import Icon from './Icon';

/** Ticks once a second while `active`, so the clock on screen moves. */
export function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

const tap = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);

/**
 * The Gravar button's screen, Strava-style: pick the type, start the clock, pause or
 * resume, then finish into the usual "Registrar treino" sheet with the time filled in.
 * It can be minimized while recording (a pill above the tab bar brings it back).
 */
export default function RecordSheet() {
  const insets = useSafeAreaInsets();
  const { recording, screenOpen, closeScreen, start, pause, resume, setType, clear } = useRecording();
  const openLog = useCheckInSheet((s) => s.open);
  const openLogWith = useCheckInSheet((s) => s.openWith);
  const running = !!recording && recording.pausedAt == null;
  const now = useNow(screenOpen && running);
  const [type, setLocalType] = useState('GI');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const discardTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (recording) setLocalType(recording.sessionType);
  }, [recording]);
  useEffect(() => () => {
    if (discardTimer.current) clearTimeout(discardTimer.current);
  }, []);

  const TYPES = [
    { key: 'GI', label: t('checkin.type.GI') },
    { key: 'NOGI', label: t('checkin.type.NOGI') },
    { key: 'OPEN_MAT', label: t('checkin.type.OPEN_MAT') },
  ];
  const chooseType = (key: string) => {
    setLocalType(key);
    setType(key);
  };

  const ms = recording ? elapsedMs(recording, now) : 0;
  const status = !recording ? t('record.ready') : running ? t('record.recording') : t('record.paused');

  const finish = () => {
    if (!recording) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    pause();
    const minutes = Math.min(600, Math.max(5, Math.round(elapsedMs(recording) / 60_000)));
    closeScreen();
    openLogWith({
      sessionType: recording.sessionType,
      durationMinutes: minutes,
      date: new Date(recording.startedAt),
      fromRecording: true,
      elapsedMs: elapsedMs(recording),
    });
  };

  const discard = () => {
    if (!confirmDiscard) {
      setConfirmDiscard(true);
      if (discardTimer.current) clearTimeout(discardTimer.current);
      discardTimer.current = setTimeout(() => setConfirmDiscard(false), 4000);
      return;
    }
    setConfirmDiscard(false);
    clear();
    closeScreen();
  };

  const logPast = () => {
    closeScreen();
    openLog();
  };

  return (
    <Modal visible={screenOpen} animationType="slide" onRequestClose={closeScreen} statusBarTranslucent>
      <View style={[styles.container, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.header}>
          <Pressable onPress={closeScreen} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('record.minimize')}>
            <Icon name="chevron-down" size={28} color={palette.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>{t('record.title')}</Text>
          <View style={{ width: 28 }} />
        </View>

        <View style={styles.types}>
          {TYPES.map((x) => (
            <Pressable
              key={x.key}
              style={[styles.chip, type === x.key && styles.chipOn]}
              onPress={() => chooseType(x.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: type === x.key }}>
              <Text style={[styles.chipText, type === x.key && styles.chipTextOn]}>{x.label}</Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.clock}>
          <View style={styles.statusRow}>
            {recording && <View style={[styles.dot, !running && styles.dotPaused]} />}
            <Text style={[styles.status, running && styles.statusOn]}>{status}</Text>
          </View>
          <Text style={styles.time} accessibilityRole="timer" accessibilityLabel={`${t('record.matTime')} ${formatElapsed(ms)}`}>
            {formatElapsed(ms)}
          </Text>
          <Text style={styles.matTime}>{t('record.matTime')}</Text>
          {recording && <Text style={styles.hint}>{t('record.hint')}</Text>}
        </View>

        <View style={styles.controls}>
          {!recording ? (
            <>
              <Pressable
                style={({ pressed }) => [styles.bigButton, styles.red, pressed && styles.pressed]}
                onPress={() => {
                  tap();
                  start(type);
                }}
                accessibilityRole="button"
                accessibilityLabel={t('record.start')}>
                <Icon name="play" size={34} color="#FFFFFF" />
              </Pressable>
              <Text style={styles.buttonLabel}>{t('record.start')}</Text>
              <Pressable onPress={logPast} hitSlop={8} style={styles.linkRow} accessibilityRole="button">
                <Icon name="history" size={16} color={palette.textSecondary} />
                <Text style={styles.link}>{t('record.logPast')}</Text>
              </Pressable>
            </>
          ) : running ? (
            <>
              <Pressable
                style={({ pressed }) => [styles.bigButton, styles.dark, pressed && styles.pressed]}
                onPress={() => {
                  tap();
                  pause();
                }}
                accessibilityRole="button"
                accessibilityLabel={t('record.pause')}>
                <Icon name="pause" size={34} color={palette.textPrimary} />
              </Pressable>
              <Text style={styles.buttonLabel}>{t('record.pause')}</Text>
            </>
          ) : (
            <>
              <View style={styles.pair}>
                <View style={styles.pairItem}>
                  <Pressable
                    style={({ pressed }) => [styles.bigButton, styles.dark, pressed && styles.pressed]}
                    onPress={() => {
                      tap();
                      resume();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('record.resume')}>
                    <Icon name="play" size={32} color={palette.textPrimary} />
                  </Pressable>
                  <Text style={styles.buttonLabel}>{t('record.resume')}</Text>
                </View>
                <View style={styles.pairItem}>
                  <Pressable
                    style={({ pressed }) => [styles.bigButton, styles.red, pressed && styles.pressed]}
                    onPress={finish}
                    accessibilityRole="button"
                    accessibilityLabel={t('record.finish')}>
                    <Icon name="stop" size={28} color="#FFFFFF" />
                  </Pressable>
                  <Text style={styles.buttonLabel}>{t('record.finish')}</Text>
                </View>
              </View>
              <Pressable onPress={discard} hitSlop={8} style={styles.linkRow} accessibilityRole="button">
                <Text style={[styles.link, confirmDiscard && styles.linkDanger]}>
                  {confirmDiscard ? t('record.discardConfirm') : t('record.discard')}
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = makeStyles(() => ({
  container: { flex: 1, backgroundColor: palette.background, paddingHorizontal: 24 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44 },
  headerTitle: { color: palette.textPrimary, fontSize: 17, fontWeight: 'bold' },
  types: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 20 },
  chip: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: palette.surface,
  },
  chipOn: { backgroundColor: palette.primary },
  chipText: { color: palette.textSecondary, fontWeight: 'bold', fontSize: 14 },
  chipTextOn: { color: '#FFFFFF' },
  clock: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: palette.primary },
  dotPaused: { backgroundColor: palette.textSecondary },
  status: { color: palette.textSecondary, fontSize: 15, fontWeight: 'bold', letterSpacing: 1, textTransform: 'uppercase' },
  statusOn: { color: palette.primary },
  time: {
    color: palette.textPrimary,
    fontSize: 76,
    fontWeight: 'bold',
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  matTime: { color: palette.textSecondary, fontSize: 15, marginTop: 2 },
  hint: { color: palette.textSecondary, fontSize: 13, marginTop: 24, textAlign: 'center', opacity: 0.8 },
  controls: { alignItems: 'center', minHeight: 190 },
  bigButton: { width: 84, height: 84, borderRadius: 42, alignItems: 'center', justifyContent: 'center' },
  red: { backgroundColor: palette.primary },
  dark: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.outline },
  pressed: { opacity: 0.8, transform: [{ scale: 0.96 }] },
  buttonLabel: { color: palette.textPrimary, fontSize: 14, fontWeight: 'bold', marginTop: 10 },
  pair: { flexDirection: 'row', gap: 48 },
  pairItem: { alignItems: 'center' },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 24, paddingVertical: 6 },
  link: { color: palette.textSecondary, fontSize: 14 },
  linkDanger: { color: palette.primary, fontWeight: 'bold' },
}));
