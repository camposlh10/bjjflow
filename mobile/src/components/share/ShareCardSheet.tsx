import { useQuery } from '@tanstack/react-query';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { LinearGradient } from 'expo-linear-gradient';
import { ReactNode, createRef, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { Text } from 'react-native-paper';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { getStats } from '../../api/checkins';
import { FeedItem, getUserTrainingDays, shareFeedItem } from '../../api/feed';
import { getUserProfile } from '../../api/users';
import { t } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { ShareTarget, useShareCard } from '../../store/shareCardStore';
import { makeStyles } from '../../theme/theme';
import Icon from '../Icon';
import { WEEKS, addDays, buildWeeks, iso, mondayOf } from '../profile/ProfileProgress';
import {
  CARD_W,
  ProgressCardStory,
  ProgressData,
  ProgressSticker,
  STICKER_H,
  STORY_H,
  TrainingCardStory,
  TrainingPhotoStory,
  TrainingSticker,
} from './ShareCards';

type Template = { key: string; label: string; height: number; sticker: boolean; node: ReactNode };

function trainingTemplates(item: FeedItem): Template[] {
  return [
    { key: 'sticker', label: t('share.template.sticker'), height: STICKER_H, sticker: true, node: <TrainingSticker item={item} /> },
    ...(item.photoUrl
      ? [{ key: 'photo', label: t('share.template.photo'), height: STORY_H, sticker: false, node: <TrainingPhotoStory item={item} /> }]
      : []),
    { key: 'card', label: t('share.template.card'), height: STORY_H, sticker: false, node: <TrainingCardStory item={item} /> },
  ];
}

function progressTemplates(data: ProgressData): Template[] {
  return [
    { key: 'sticker', label: t('share.template.sticker'), height: STICKER_H, sticker: true, node: <ProgressSticker data={data} /> },
    { key: 'card', label: t('share.template.card'), height: STORY_H, sticker: false, node: <ProgressCardStory data={data} /> },
  ];
}

/** Your progress, gathered the same way as the profile's Progresso tab. */
function useProgressData(enabled: boolean): ProgressData | null {
  const me = useAuthStore((s) => s.user);
  const today = new Date();
  const thisMonday = mondayOf(today);
  const firstWeek = addDays(thisMonday, -(WEEKS - 1) * 7);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const from = iso(firstWeek < monthStart ? firstWeek : monthStart);
  const stats = useQuery({ queryKey: ['stats'], queryFn: getStats, enabled });
  // Name and photo as the profile shows them (already cached from Início).
  const profile = useQuery({
    queryKey: ['userProfile', me?.id ?? 0],
    queryFn: () => getUserProfile(me!.id),
    enabled: enabled && !!me,
  });
  const days = useQuery({
    queryKey: ['userTrainingDays', me?.id ?? 0, from],
    queryFn: () => getUserTrainingDays(me!.id, from),
    enabled: enabled && !!me,
  });
  if (!enabled || !me || !stats.data || !days.data) return null;
  return {
    name: profile.data?.displayName ?? me.displayName,
    avatarUrl: profile.data?.avatarUrl ?? null,
    streak: stats.data.currentStreak,
    weeks: buildWeeks(days.data, 'ALL', thisMonday),
    days: days.data,
    today,
  };
}

/**
 * Strava-style sharing: swipe between pictures of a training (or of your progress),
 * then hand the one on screen to the share sheet (Instagram Stories, WhatsApp…) or
 * save it to the gallery. Saved at 3× (1080px wide); the "sticker" ones keep a
 * transparent background to lay over your own photo.
 */
export default function ShareCardSheet() {
  const target = useShareCard((s) => s.target);
  const close = useShareCard((s) => s.close);
  return target ? <SheetBody target={target} onClose={close} /> : null;
}

function SheetBody({ target, onClose }: { target: ShareTarget; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const progress = useProgressData(target.kind === 'progress');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<'share' | 'save' | null>(null);

  const templates = target.kind === 'training' ? trainingTemplates(target.item) : progress ? progressTemplates(progress) : [];
  const refs = useMemo(() => templates.map(() => createRef<View>()), [templates.length]);

  // Fit a full story on screen; the saved picture is full size either way.
  const scale = Math.min((height - insets.top - insets.bottom - 230) / STORY_H, (width * 0.84) / CARD_W, 1);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const p = Math.round(e.nativeEvent.contentOffset.x / width);
    if (p !== page) setPage(p);
  };

  const capture = async (): Promise<string | null> => {
    const tpl = templates[page];
    const ref = refs[page];
    if (!tpl || !ref?.current) return null;
    return captureRef(ref, { format: 'png', quality: 1, width: CARD_W * 3, height: tpl.height * 3 });
  };

  const share = async () => {
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
      Alert.alert(t('compete.story.unavailable'));
      return;
    }
    setBusy('share');
    try {
      const uri = await capture();
      if (!uri) return;
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('share.title') });
      if (target.kind === 'training' && target.item.checkInId > 0) shareFeedItem(target.item.checkInId).catch(() => undefined);
    } catch {
      // Closing the share sheet without picking an app is not an error.
    } finally {
      setBusy(null);
    }
  };

  const save = async () => {
    if (Platform.OS === 'web') {
      Alert.alert(t('compete.story.unavailable'));
      return;
    }
    setBusy('save');
    try {
      // Write-only: saving a picture doesn't need to read the gallery.
      const perm = await MediaLibrary.requestPermissionsAsync(true);
      if (!perm.granted) {
        Alert.alert(t('share.savePermission'));
        return;
      }
      const uri = await capture();
      if (!uri) return;
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert(t('share.saved'));
    } catch {
      Alert.alert(t('share.error'));
    } finally {
      setBusy(null);
    }
  };

  const current = templates[page];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.top}>
          <Text style={styles.title}>{t('share.title')}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('a11y.close')}>
            <Icon name="close" size={26} color="#FFFFFF" />
          </Pressable>
        </View>

        {templates.length === 0 ? (
          <View style={styles.loading}>
            <ActivityIndicator color="#FFFFFF" />
          </View>
        ) : (
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={onScroll}
            scrollEventThrottle={32}
            style={{ flexGrow: 0 }}>
            {templates.map((tpl, i) => (
              <View key={tpl.key} style={[styles.page, { width, height: STORY_H * scale }]}>
                {/* The sticker is previewed on a story-sized stand-in photo, where it will
                    sit on Instagram. The stand-in is outside the captured view: the saved
                    picture stays transparent. */}
                <View style={{ width: CARD_W * scale, height: (tpl.sticker ? STORY_H : tpl.height) * scale }}>
                  {tpl.sticker && (
                    <LinearGradient
                      colors={['#5B6470', '#2B3038', '#14161A']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={[styles.stickerBack, { borderRadius: 18 * scale }]}
                    />
                  )}
                  <View
                    style={{
                      transform: [{ scale }],
                      transformOrigin: 'top left',
                      width: CARD_W,
                      height: tpl.height,
                      marginTop: tpl.sticker ? STORY_H * 0.24 * scale : 0,
                    }}>
                    <View
                      ref={refs[i]}
                      collapsable={false}
                      style={{ width: CARD_W, height: tpl.height, borderRadius: tpl.sticker ? 0 : 18, overflow: 'hidden' }}>
                      {tpl.node}
                    </View>
                  </View>
                </View>
              </View>
            ))}
          </ScrollView>
        )}

        <View style={styles.bottom}>
          {templates.length > 1 && (
            <View style={styles.dots}>
              {templates.map((tpl, i) => (
                <View key={tpl.key} style={[styles.dot, i === page && styles.dotOn]} />
              ))}
            </View>
          )}
          {current && (
            <Text style={styles.caption}>
              {current.label}
              {current.sticker ? ` · ${t('share.stickerHint')}` : ''}
            </Text>
          )}
          <View style={styles.buttons}>
            <Pressable
              style={({ pressed }) => [styles.btn, styles.btnGhost, pressed && { opacity: 0.85 }]}
              onPress={save}
              disabled={!!busy || !current}
              accessibilityRole="button">
              {busy === 'save' ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Icon name="tray-arrow-down" size={18} color="#FFFFFF" />
                  <Text style={styles.btnText}>{t('share.save')}</Text>
                </>
              )}
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.btn, styles.btnPrimary, pressed && { opacity: 0.85 }]}
              onPress={share}
              disabled={!!busy || !current}
              accessibilityRole="button">
              {busy === 'share' ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Icon name="share-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.btnText}>{t('compete.story.share')}</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = makeStyles(() => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.96)', justifyContent: 'space-between' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 8 },
  title: { color: '#FFFFFF', fontSize: 17, fontWeight: 'bold' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  page: { alignItems: 'center', justifyContent: 'center' },
  stickerBack: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  bottom: { gap: 12, paddingHorizontal: 20 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.3)' },
  dotOn: { backgroundColor: '#FFFFFF', width: 18 },
  caption: { color: 'rgba(255,255,255,0.75)', fontSize: 13, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, height: 48, borderRadius: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnGhost: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
  btnPrimary: { backgroundColor: '#E63946' },
  btnText: { color: '#FFFFFF', fontSize: 15, fontWeight: 'bold' },
}));
