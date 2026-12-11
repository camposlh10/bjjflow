import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';

import { t } from '../i18n';
import { elapsedMs, formatElapsed, useRecording } from '../store/recordingStore';
import { makeStyles, palette } from '../theme/theme';
import { useNow } from './RecordSheet';

/**
 * While a session is being recorded and the recorder is minimized, a pill floats
 * above the tab bar (right side; the sync pill sits on the left) with the live
 * clock. Tapping it reopens the recorder.
 */
export default function RecordingPill() {
  const recording = useRecording((s) => s.recording);
  const screenOpen = useRecording((s) => s.screenOpen);
  const openScreen = useRecording((s) => s.openScreen);
  const running = !!recording && recording.pausedAt == null;
  const now = useNow(!!recording && !screenOpen && running);

  if (!recording || screenOpen) return null;
  const label = running ? t('record.recording') : t('record.paused');
  const time = formatElapsed(elapsedMs(recording, now));

  return (
    <Pressable
      style={[styles.pill, running && styles.pillOn]}
      onPress={openScreen}
      accessibilityRole="button"
      accessibilityLabel={`${t('record.pillOpen')}: ${label} ${time}`}>
      <View style={[styles.dot, !running && styles.dotPaused]} />
      <Text style={styles.text}>{label}</Text>
      <Text style={styles.time}>{time}</Text>
    </Pressable>
  );
}

const styles = makeStyles(() => ({
  pill: {
    position: 'absolute',
    right: 12,
    bottom: '100%',
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: palette.surfaceVariant,
    borderWidth: 1,
    borderColor: palette.outline,
  },
  pillOn: { borderColor: palette.primary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: palette.primary },
  dotPaused: { backgroundColor: palette.textSecondary },
  text: { color: palette.textPrimary, fontSize: 13, fontWeight: 'bold' },
  time: { color: palette.textPrimary, fontSize: 13, fontVariant: ['tabular-nums'] },
}));
