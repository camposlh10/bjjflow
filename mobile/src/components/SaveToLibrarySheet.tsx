import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { uploadMedia } from '../api/posts';
import { createPersonalTechnique, getLinkPreview, getPersonalTechniques } from '../api/techniques';
import { t, tf } from '../i18n';
import { navigationRef } from '../navigation/navigationRef';
import { isOfflineRequired } from '../offline/write';
import { useShareInbox, type SharedVideo } from '../store/shareInboxStore';
import { makeStyles, palette } from '../theme/theme';
import { PROVIDER_COLOR, PROVIDER_LABEL, providerOf } from '../utils/videoLinks';
import Icon, { type IconName } from './Icon';

const MAX_FOLDER = 20;

/**
 * "Salvar na biblioteca": opens on its own when a video is shared into BJJ Flow (or a link is
 * pasted in Minhas técnicas), already filled in with the video's title and thumbnail.
 */
export default function SaveToLibrarySheet() {
  const pending = useShareInbox((s) => s.pending);
  const clear = useShareInbox((s) => s.clear);
  if (!pending) return null;
  // Keyed so a second share starts from a clean form.
  const key = pending.kind === 'link' ? pending.url : pending.kind === 'file' ? pending.uri : 'none';
  return <SaveForm key={key} item={pending} onClose={clear} />;
}

function SaveForm({ item, onClose }: { item: SharedVideo; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const link = item.kind === 'link' ? item : null;
  const file = item.kind === 'file' ? item : null;
  const provider = providerOf(link?.url);

  const preview = useQuery({
    queryKey: ['linkPreview', link?.url],
    queryFn: () => getLinkPreview(link!.url),
    enabled: !!link,
    staleTime: Infinity,
    retry: 1,
  });
  const library = useQuery({ queryKey: ['personalTechniques'], queryFn: getPersonalTechniques });

  const [name, setName] = useState(link?.title?.trim() ?? '');
  const [nameEdited, setNameEdited] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [newFolder, setNewFolder] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [frame, setFrame] = useState<string | null>(null);

  // The preview's title fills the name unless they already typed one.
  useEffect(() => {
    if (!nameEdited && preview.data?.title) setName(preview.data.title);
  }, [preview.data?.title, nameEdited]);

  // A frame of a shared video file, as its thumbnail.
  useEffect(() => {
    if (!file || Platform.OS === 'web') return;
    VideoThumbnails.getThumbnailAsync(file.uri, { time: 1000, quality: 0.7 })
      .then((r) => setFrame(r.uri))
      .catch(() => {});
  }, [file]);

  const folders = useMemo(
    () => Array.from(new Set((library.data ?? []).map((p) => p.category).filter((c): c is string => !!c))),
    [library.data],
  );
  const savedUrl = preview.data?.url ?? link?.url;
  const alreadySaved = !!savedUrl && (library.data ?? []).some((p) => p.videoUrl === savedUrl || p.videoUrl === link?.url);

  const fallbackName = file
    ? tf('library.save.fileName', { date: new Date().toLocaleDateString() })
    : tf('library.save.linkName', { app: PROVIDER_LABEL[provider] });

  const save = useMutation({
    mutationFn: async () => {
      const category = (newFolder ?? folder)?.trim() || null;
      const base = { name: name.trim() || fallbackName, category, notes: notes.trim() || null };
      if (link) {
        return createPersonalTechnique({
          ...base,
          videoUrl: savedUrl,
          thumbnailUrl: preview.data?.thumbnailUrl ?? null,
        });
      }
      const video = await uploadMedia({ uri: file!.uri, name: file!.name, type: file!.mimeType || 'video/mp4' });
      let thumbnailKey: string | null = null;
      if (frame) {
        thumbnailKey = await uploadMedia({ uri: frame, name: 'thumbnail.jpg', type: 'image/jpeg' })
          .then((r) => r.key)
          .catch(() => null);
      }
      return createPersonalTechnique({ ...base, mediaKey: video.key, thumbnailKey });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['personalTechniques'] });
      onClose();
      if (navigationRef.isReady()) {
        (navigationRef.navigate as (name: string, params: object) => void)('Progress', {
          screen: 'Techniques',
          params: { tab: 'mine' },
          initial: false,
        });
      }
    },
    onError: (e) => Alert.alert(t(isOfflineRequired(e) ? 'library.save.offline' : 'library.save.fail')),
  });

  if (item.kind === 'unsupported') {
    return (
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialog}>
            <Icon name="video-off-outline" size={34} color={palette.textSecondary} />
            <Text style={styles.dialogTitle}>{t('library.unsupported.title')}</Text>
            <Text style={styles.dialogText}>{t('library.unsupported.text')}</Text>
            <Pressable style={styles.dialogBtn} onPress={onClose}>
              <Text style={styles.saveText}>{t('library.ok')}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    );
  }

  const thumb = link ? preview.data?.thumbnailUrl : frame;
  const busy = save.isPending;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <Pressable onPress={onClose} hitSlop={12} disabled={busy} accessibilityLabel={t('library.close')}>
            <Icon name="close" size={26} color={palette.textPrimary} />
          </Pressable>
          <Text style={styles.headerTitle}>{t('library.save.title')}</Text>
          <View style={{ width: 26 }} />
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.thumbBox}>
              {thumb ? (
                <Image source={{ uri: thumb }} style={styles.thumb} resizeMode="cover" />
              ) : link && preview.isLoading ? (
                <ActivityIndicator color={palette.textSecondary} />
              ) : (
                <Icon name={file ? 'video-outline' : 'web'} size={36} color={palette.textSecondary} />
              )}
              <View style={styles.playBadge}>
                <Icon name="play" size={18} color="#FFFFFF" />
              </View>
            </View>
            <View style={styles.cardInfo}>
              {link ? (
                <View style={[styles.providerPill, { backgroundColor: PROVIDER_COLOR[provider] + '26' }]}>
                  <View style={[styles.providerDot, { backgroundColor: PROVIDER_COLOR[provider] }]} />
                  <Text style={styles.providerText}>{PROVIDER_LABEL[provider]}</Text>
                </View>
              ) : (
                <View style={styles.providerPill}>
                  <Icon name="video-outline" size={14} color={palette.textSecondary} />
                  <Text style={styles.providerText}>{t('library.save.fromPhone')}</Text>
                </View>
              )}
              {!!preview.data?.author && <Text style={styles.author}>{preview.data.author}</Text>}
              <Text style={styles.url} numberOfLines={1}>
                {link ? savedUrl : file?.name}
              </Text>
            </View>
          </View>

          {alreadySaved && (
            <View style={styles.notice}>
              <Icon name="information" size={16} color={palette.pro} />
              <Text style={styles.noticeText}>{t('library.save.already')}</Text>
            </View>
          )}

          <TextInput
            mode="outlined"
            label={t('library.save.name')}
            placeholder={fallbackName}
            value={name}
            maxLength={120}
            onChangeText={(v) => {
              setNameEdited(true);
              setName(v);
            }}
            style={styles.input}
          />

          <Text style={styles.label}>{t('library.save.folder')}</Text>
          <View style={styles.chips}>
            {folders.map((f) => (
              <Chip
                key={f}
                label={f}
                active={newFolder === null && folder === f}
                onPress={() => {
                  setNewFolder(null);
                  setFolder(folder === f ? null : f);
                }}
              />
            ))}
            <Chip
              label={t('library.save.newFolder')}
              icon="plus"
              active={newFolder !== null}
              onPress={() => setNewFolder(newFolder === null ? '' : null)}
            />
          </View>
          {newFolder !== null && (
            <TextInput
              mode="outlined"
              dense
              autoFocus
              placeholder={t('library.save.folderPlaceholder')}
              value={newFolder}
              maxLength={MAX_FOLDER}
              onChangeText={setNewFolder}
              style={styles.input}
            />
          )}

          <TextInput
            mode="outlined"
            label={t('library.save.notes')}
            placeholder={t('library.save.notesPlaceholder')}
            value={notes}
            maxLength={1000}
            multiline
            onChangeText={setNotes}
            style={[styles.input, { minHeight: 90 }]}
          />
        </ScrollView>

        <View style={[styles.footer, { paddingBottom: insets.bottom + 12 }]}>
          <Pressable style={[styles.saveBtn, busy && { opacity: 0.7 }]} onPress={() => save.mutate()} disabled={busy}>
            {busy ? (
              <>
                <ActivityIndicator color="#FFFFFF" />
                <Text style={styles.saveText}>{t(file ? 'library.save.uploading' : 'library.save.saving')}</Text>
              </>
            ) : (
              <>
                <Icon name="bookmark-outline" size={20} color="#FFFFFF" />
                <Text style={styles.saveText}>{t('library.save.button')}</Text>
              </>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Chip({ label, active, onPress, icon }: { label: string; active: boolean; onPress: () => void; icon?: IconName }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      {!!icon && <Icon name={icon} size={14} color={active ? '#FFFFFF' : palette.textSecondary} />}
      <Text style={[styles.chipText, active && { color: '#FFFFFF' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = makeStyles(() => ({
  screen: { flex: 1, backgroundColor: palette.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
  },
  headerTitle: { fontSize: 17, fontWeight: '700', color: palette.textPrimary },
  body: { padding: 18, paddingTop: 8, gap: 14 },
  card: { borderRadius: 16, overflow: 'hidden', backgroundColor: palette.surface },
  thumbBox: {
    height: 190,
    backgroundColor: palette.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: { ...{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } },
  playBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#000000AA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardInfo: { padding: 14, gap: 6 },
  providerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: palette.surfaceVariant,
  },
  providerDot: { width: 8, height: 8, borderRadius: 4 },
  providerText: { fontSize: 12, fontWeight: '700', color: palette.textPrimary },
  author: { fontSize: 14, fontWeight: '600', color: palette.textPrimary },
  url: { fontSize: 12, color: palette.textSecondary },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: palette.pro + '1F',
  },
  noticeText: { flex: 1, color: palette.textPrimary, fontSize: 13 },
  input: { backgroundColor: palette.surface },
  label: { fontSize: 13, fontWeight: '600', color: palette.textSecondary, marginBottom: -4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    height: 34,
    borderRadius: 17,
    backgroundColor: palette.surfaceVariant,
  },
  chipActive: { backgroundColor: palette.primary },
  chipText: { fontSize: 13, fontWeight: '600', color: palette.textPrimary },
  footer: { paddingHorizontal: 18, paddingTop: 10, borderTopWidth: 1, borderTopColor: palette.outline + '55' },
  saveBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: palette.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  dialogBackdrop: { flex: 1, backgroundColor: '#000000AA', alignItems: 'center', justifyContent: 'center', padding: 28 },
  dialog: { width: '100%', borderRadius: 20, padding: 22, gap: 10, alignItems: 'center', backgroundColor: palette.surface },
  dialogTitle: { fontSize: 17, fontWeight: '700', color: palette.textPrimary, textAlign: 'center' },
  dialogText: { fontSize: 14, color: palette.textSecondary, textAlign: 'center' },
  dialogBtn: {
    marginTop: 6,
    alignSelf: 'stretch',
    height: 46,
    borderRadius: 23,
    backgroundColor: palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
