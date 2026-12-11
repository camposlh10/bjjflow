import Icon from '../components/Icon';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from 'react-native-paper';

import { resolveMediaUrl } from '../api/posts';
import {
  Technique,
  getFavoriteTechniques,
  getPersonalTechniques,
  getTechniques,
  toggleTechniqueFavorite,
} from '../api/techniques';
import LinkVideoModal from '../components/LinkVideoModal';
import VideoModal from '../components/VideoModal';
import { useShareInbox } from '../store/shareInboxStore';
import { PROVIDER_COLOR, PROVIDER_LABEL, extractUrl, providerOf } from '../utils/videoLinks';
import { CATEGORY_COLORS, DIFFICULTY_LABELS, categoryLabel } from '../constants/techniques';
import { t } from '../i18n';
import type { ProgressStackParamList } from '../navigation/ProgressNavigator';
import { makeStyles, palette } from '../theme/theme';
import { CardSkeleton, SkeletonList } from '../components/Skeleton';

type Nav = NativeStackNavigationProp<ProgressStackParamList>;
const FAV = '__FAV__';

export default function TechniquesScreen() {
  const navigation = useNavigation<Nav>();
  const route = useRoute<RouteProp<ProgressStackParamList, 'Techniques'>>();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'library' | 'mine'>(route.params?.tab ?? 'library');
  const [watching, setWatching] = useState<{ url: string; title: string } | null>(null);
  const receiveShare = useShareInbox((s) => s.receive);

  // Saving a shared video lands here, on Minhas técnicas.
  useEffect(() => {
    if (route.params?.tab) setTab(route.params.tab);
  }, [route.params?.tab]);

  const pasteLink = async () => {
    const url = extractUrl(await Clipboard.getStringAsync().catch(() => ''));
    if (url) receiveShare({ kind: 'link', url });
    else Alert.alert(t('library.paste.none'), t('library.paste.howTo'));
  };
  const [category, setCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  const [mineCategory, setMineCategory] = useState<string | null>(null);

  const list = useQuery({
    queryKey: ['techniques', category === FAV ? null : category, search.trim()],
    queryFn: () => getTechniques({ category: category && category !== FAV ? category : undefined, q: search.trim() || undefined }),
  });
  const favorites = useQuery({ queryKey: ['favoriteTechniques'], queryFn: getFavoriteTechniques, enabled: category === FAV });
  const personal = useQuery({ queryKey: ['personalTechniques'], queryFn: getPersonalTechniques, enabled: tab === 'mine' });

  const fav = useMutation({
    mutationFn: (id: number) => toggleTechniqueFavorite(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['techniques'] });
      qc.invalidateQueries({ queryKey: ['favoriteTechniques'] });
    },
  });

  const items: Technique[] = category === FAV ? favorites.data ?? [] : list.data?.items ?? [];
  const categories = list.data?.categories ?? [];

  // Personal library organized by the category names the user assigns ("files").
  const mineData = personal.data ?? [];
  const mineCategories = Array.from(new Set(mineData.map((p) => p.category).filter((c): c is string => !!c)));
  const mineItems = mineCategory ? mineData.filter((p) => p.category === mineCategory) : mineData;

  return (
    <View style={styles.screen}>
      <View style={styles.segment}>
        {(['library', 'mine'] as const).map((key) => (
          <Pressable
            key={key}
            onPress={() => setTab(key)}
            style={[styles.segmentBtn, tab === key && styles.segmentActive]}>
            <Text style={[styles.segmentText, tab === key && styles.segmentTextActive]}>
              {t(key === 'library' ? 'techniques.tab.library' : 'techniques.tab.mine')}
            </Text>
          </Pressable>
        ))}
      </View>

      {tab === 'library' ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <TextInput
            mode="outlined"
            dense
            placeholder={t('techniques.search')}
            value={search}
            onChangeText={setSearch}
            left={<TextInput.Icon icon="magnify" />}
            style={styles.search}
          />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label={t('techniques.all')} active={category === null} onPress={() => setCategory(null)} />
            <Chip label={t('techniques.favorites')} icon="star" active={category === FAV} onPress={() => setCategory(FAV)} />
            {categories.map((c) => (
              <Chip
                key={c.category}
                label={`${categoryLabel(c.category)} ${c.count}`}
                color={CATEGORY_COLORS[c.category]}
                active={category === c.category}
                onPress={() => setCategory(c.category)}
              />
            ))}
          </ScrollView>

          {list.isLoading || (category === FAV && favorites.isLoading) ? (
            <SkeletonList count={6} gap={10} style={{ marginTop: 16 }}>
              {() => <CardSkeleton height={64} radius={14} />}
            </SkeletonList>
          ) : items.length === 0 ? (
            <Text style={styles.empty}>{t('techniques.empty')}</Text>
          ) : (
            items.map((tech) => (
              <Pressable
                key={tech.id}
                style={styles.row}
                onPress={() => navigation.navigate('TechniqueDetail', { id: tech.id })}>
                <View style={[styles.dot, { backgroundColor: CATEGORY_COLORS[tech.category] ?? palette.primary }]} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{tech.name}</Text>
                  <Text style={styles.rowSub}>
                    {categoryLabel(tech.category)}
                    {tech.position ? ` · ${tech.position}` : ''} · {DIFFICULTY_LABELS[tech.difficulty]}
                  </Text>
                </View>
                <Pressable hitSlop={10} onPress={() => fav.mutate(tech.id)}>
                  <Icon
                    name={tech.favorite ? 'star' : 'star-outline'}
                    size={22}
                    color={tech.favorite ? palette.pro : palette.textSecondary}
                  />
                </Pressable>
              </Pressable>
            ))
          )}
        </ScrollView>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <View style={styles.addRow}>
            <Pressable style={[styles.addBtn, { flex: 1 }]} onPress={pasteLink}>
              <Icon name="content-copy" size={18} color={palette.primary} />
              <Text style={styles.addText}>{t('library.paste.button')}</Text>
            </Pressable>
            <Pressable
              style={[styles.addBtn, { flex: 1 }]}
              onPress={() => navigation.navigate('PersonalTechniqueEditor', {})}>
              <Icon name="plus-circle" size={18} color={palette.primary} />
              <Text style={styles.addText}>{t('techniques.mine.add')}</Text>
            </Pressable>
          </View>
          <View style={styles.shareHint}>
            <Icon name="share-outline" size={16} color={palette.textSecondary} />
            <Text style={styles.shareHintText}>{t('library.hint')}</Text>
          </View>
          {mineCategories.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label={t('techniques.all')} active={mineCategory === null} onPress={() => setMineCategory(null)} />
              {mineCategories.map((c) => (
                <Chip
                  key={c}
                  label={c}
                  active={mineCategory === c}
                  onPress={() => setMineCategory(mineCategory === c ? null : c)}
                />
              ))}
            </ScrollView>
          )}
          {personal.isLoading ? (
            <SkeletonList count={6} gap={10} style={{ marginTop: 16 }}>
              {() => <CardSkeleton height={64} radius={14} />}
            </SkeletonList>
          ) : mineData.length === 0 ? (
            <Text style={styles.empty}>{t('techniques.mine.empty')}</Text>
          ) : (
            mineItems.map((p) => {
              const hasVideo = !!(p.mediaUrl || p.videoUrl);
              const provider = p.videoUrl ? providerOf(p.videoUrl) : null;
              const play = () => {
                if (p.mediaUrl) setPlaying(resolveMediaUrl(p.mediaUrl));
                else if (p.videoUrl) setWatching({ url: p.videoUrl, title: p.name });
              };
              return (
              <Pressable
                key={p.id}
                style={styles.row}
                onPress={() => navigation.navigate('PersonalTechniqueEditor', { technique: p })}>
                {hasVideo ? (
                  <Pressable onPress={play} style={styles.thumbBox} accessibilityLabel={t('techniques.watchVideo')}>
                    {p.thumbnailUrl ? (
                      <Image source={{ uri: resolveMediaUrl(p.thumbnailUrl) }} style={StyleSheet.absoluteFill} />
                    ) : (
                      <View style={[StyleSheet.absoluteFill, { backgroundColor: (p.color ?? palette.primary) + '33' }]} />
                    )}
                    <View style={styles.thumbPlay}>
                      <Icon name="play" size={14} color="#FFFFFF" />
                    </View>
                    {provider && provider !== 'link' && (
                      <View style={[styles.thumbBadge, { backgroundColor: PROVIDER_COLOR[provider] }]}>
                        <Text style={styles.thumbBadgeText}>{PROVIDER_LABEL[provider]}</Text>
                      </View>
                    )}
                  </Pressable>
                ) : (
                  <View style={[styles.dot, { backgroundColor: p.color ?? palette.primary }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowName}>{p.name}</Text>
                  {!!(p.category || p.notes) && (
                    <Text style={styles.rowSub} numberOfLines={1}>
                      {[p.category && categoryLabel(p.category), p.notes].filter(Boolean).join(' · ')}
                    </Text>
                  )}
                </View>
                {hasVideo && (
                  <Pressable hitSlop={8} onPress={play}>
                    <Icon name="play-circle" size={24} color={palette.primary} />
                  </Pressable>
                )}
              </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      {playing && <VideoModal url={playing} onClose={() => setPlaying(null)} />}
      {watching && <LinkVideoModal url={watching.url} title={watching.title} onClose={() => setWatching(null)} />}
    </View>
  );
}

function Chip({
  label,
  active,
  onPress,
  icon,
  color,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  icon?: string;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && { backgroundColor: (color ?? palette.primary) + '26', borderColor: color ?? palette.primary }]}>
      {icon && (
        <Icon name={icon as never} size={13} color={active ? color ?? palette.primary : palette.textSecondary} />
      )}
      <Text style={[styles.chipText, active && { color: color ?? palette.primary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = makeStyles(() => ({
  screen: { flex: 1, backgroundColor: palette.background },
  segment: {
    flexDirection: 'row',
    margin: 16,
    marginBottom: 8,
    backgroundColor: palette.surface,
    borderRadius: 12,
    padding: 4,
  },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  segmentActive: { backgroundColor: palette.surfaceVariant },
  segmentText: { color: palette.textSecondary, fontWeight: '600' },
  segmentTextActive: { color: palette.textPrimary },
  body: { paddingHorizontal: 16, paddingBottom: 32 },
  search: { backgroundColor: palette.surface, marginBottom: 10 },
  chips: { gap: 8, paddingVertical: 4, paddingRight: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: palette.outline,
    backgroundColor: palette.surface,
  },
  chipText: { color: palette.textSecondary, fontSize: 12, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: palette.surface,
    borderRadius: 12,
    padding: 14,
    marginTop: 10,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowName: { color: palette.textPrimary, fontWeight: '600', fontSize: 15 },
  rowSub: { color: palette.textSecondary, fontSize: 12, marginTop: 2 },
  empty: { color: palette.textSecondary, textAlign: 'center', marginTop: 40 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: palette.primary,
    marginTop: 4,
  },
  addText: { color: palette.primary, fontWeight: '700' },
  addRow: { flexDirection: 'row', gap: 10 },
  shareHint: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4, marginBottom: 4 },
  shareHintText: { flex: 1, color: palette.textSecondary, fontSize: 12, lineHeight: 17 },
  thumbBox: {
    width: 76,
    height: 54,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: palette.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbPlay: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#000000AA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbBadge: { position: 'absolute', left: 4, bottom: 4, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  thumbBadgeText: { color: '#FFFFFF', fontSize: 8, fontWeight: '800' },
}));
