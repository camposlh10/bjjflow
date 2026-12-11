import { useMutation } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Text } from 'react-native-paper';

import { apiErrorMessage } from '../api/auth';
import { CheckInEntry, Visibility, deleteCheckIn, updateCheckIn } from '../api/checkins';
import { t } from '../i18n';
import { invalidateTrainingData } from '../offline/outbox';
import { makeStyles, palette } from '../theme/theme';
import DateField from './DateField';
import Icon from './Icon';

const TYPES = ['GI', 'NOGI', 'OPEN_MAT'] as const;
const DURATIONS = [45, 60, 75, 90, 120];

const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const durationLabel = (m: number) => (m % 60 === 0 ? `${m / 60}h` : m > 60 ? `${Math.floor(m / 60)}h${m % 60}` : `${m}min`);

/**
 * Fix or delete a logged training: day, type, length, note and who can see it.
 * Deleting asks for a second tap instead of a dialog (works everywhere, and a
 * slip of the thumb can't erase a training).
 */
export default function EditTrainingSheet({ entry, onClose }: { entry: CheckInEntry | null; onClose: () => void }) {
  const [date, setDate] = useState(new Date());
  const [type, setType] = useState<string>('GI');
  const [duration, setDuration] = useState<number>(60);
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('PRIVATE');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setDate(parse(entry.date));
    setType(entry.sessionType && TYPES.includes(entry.sessionType as (typeof TYPES)[number]) ? entry.sessionType : 'GI');
    setDuration(entry.durationMinutes ?? 60);
    setTitle(entry.title ?? '');
    setNotes(entry.notes ?? '');
    setVisibility(entry.visibility ?? 'PRIVATE');
    setConfirmDelete(false);
    setError(null);
  }, [entry]);

  const done = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    invalidateTrainingData();
    onClose();
  };
  const save = useMutation({
    mutationFn: () =>
      updateCheckIn(entry!.id, {
        date: localDate(date),
        sessionType: type,
        durationMinutes: duration,
        title: title.trim() || undefined,
        notes: notes.trim() || undefined,
        visibility,
      }),
    onSuccess: done,
    onError: (e) => setError(apiErrorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => deleteCheckIn(entry!.id),
    onSuccess: done,
    onError: (e) => setError(apiErrorMessage(e)),
  });
  const busy = save.isPending || remove.isPending;
  const durations = DURATIONS.includes(duration) ? DURATIONS : [...DURATIONS, duration].sort((a, b) => a - b);

  return (
    <Modal visible={!!entry} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.kav} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={t('a11y.close')} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <Text style={styles.title}>{t('training.edit.title')}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('a11y.close')}>
              <Icon name="close" size={22} color={palette.textSecondary} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>{t('checkin.sheet.date')}</Text>
            <DateField value={date} onChange={setDate} maximumDate={new Date()} />

            <Text style={styles.label}>{t('checkin.sheet.type')}</Text>
            <View style={styles.chips}>
              {TYPES.map((k) => (
                <Pressable key={k} onPress={() => setType(k)} style={[styles.chip, type === k && styles.chipOn]} accessibilityRole="button">
                  <Text style={[styles.chipText, type === k && styles.chipTextOn]}>{t(`checkin.type.${k}` as const)}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>{t('checkin.sheet.duration')}</Text>
            <View style={styles.chips}>
              {durations.map((m) => (
                <Pressable key={m} onPress={() => setDuration(m)} style={[styles.chip, duration === m && styles.chipOn]} accessibilityRole="button">
                  <Text style={[styles.chipText, duration === m && styles.chipTextOn]}>{durationLabel(m)}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>{t('checkin.sheet.title.label')}</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder={t('checkin.sheet.title.placeholder')}
              placeholderTextColor={palette.textSecondary}
              maxLength={80}
              style={styles.input}
            />

            <Text style={styles.label}>{t('checkin.sheet.description')}</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder={t('training.edit.notePlaceholder')}
              placeholderTextColor={palette.textSecondary}
              multiline
              maxLength={2000}
              style={styles.input}
            />

            <Text style={styles.label}>{t('checkin.sheet.visibility')}</Text>
            <View style={styles.chips}>
              {(['PUBLIC', 'PRIVATE'] as const).map((v) => (
                <Pressable key={v} onPress={() => setVisibility(v)} style={[styles.chip, styles.chipWide, visibility === v && styles.chipOn]} accessibilityRole="button">
                  <Icon name={v === 'PUBLIC' ? 'earth' : 'lock-outline'} size={15} color={visibility === v ? '#FFFFFF' : palette.textSecondary} />
                  <Text style={[styles.chipText, visibility === v && styles.chipTextOn]}>
                    {v === 'PUBLIC' ? t('checkin.sheet.visibility.public') : t('checkin.sheet.visibility.private')}
                  </Text>
                </Pressable>
              ))}
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <Pressable
              style={({ pressed }) => [styles.save, (pressed || busy) && { opacity: 0.8 }]}
              onPress={() => save.mutate()}
              disabled={busy}
              accessibilityRole="button">
              {save.isPending ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.saveText}>{t('training.edit.save')}</Text>}
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.delete, confirmDelete && styles.deleteArmed, pressed && { opacity: 0.8 }]}
              onPress={() => (confirmDelete ? remove.mutate() : setConfirmDelete(true))}
              disabled={busy}
              accessibilityRole="button">
              {remove.isPending ? (
                <ActivityIndicator color={palette.primary} />
              ) : (
                <>
                  <Icon name="trash-can-outline" size={17} color={confirmDelete ? '#FFFFFF' : palette.primary} />
                  <Text style={[styles.deleteText, confirmDelete && { color: '#FFFFFF' }]}>
                    {confirmDelete ? t('training.edit.deleteConfirm') : t('training.edit.delete')}
                  </Text>
                </>
              )}
            </Pressable>
            {confirmDelete && <Text style={styles.hint}>{t('training.edit.deleteHint')}</Text>}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = makeStyles(() => ({
  kav: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    backgroundColor: palette.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingBottom: 30,
    maxHeight: '88%',
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: palette.outline, marginVertical: 10 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  title: { color: palette.textPrimary, fontSize: 19, fontWeight: '800' },
  label: { color: palette.textSecondary, fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: palette.surfaceVariant,
  },
  chipWide: { flex: 1, justifyContent: 'center' },
  chipOn: { backgroundColor: palette.primary },
  chipText: { color: palette.textPrimary, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: '#FFFFFF' },
  input: {
    minHeight: 70,
    borderRadius: 12,
    backgroundColor: palette.background,
    color: palette.textPrimary,
    padding: 12,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  error: { color: palette.primary, fontSize: 13, marginTop: 12 },
  save: { marginTop: 22, height: 50, borderRadius: 14, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  delete: {
    marginTop: 10,
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: palette.primary + '66',
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteArmed: { backgroundColor: palette.primary, borderColor: palette.primary },
  deleteText: { color: palette.primary, fontSize: 15, fontWeight: '700' },
  hint: { color: palette.textSecondary, fontSize: 12, textAlign: 'center', marginTop: 8 },
}));
