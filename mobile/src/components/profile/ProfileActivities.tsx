import { useInfiniteQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';

import { FeedItem, getUserFeed } from '../../api/feed';
import { t } from '../../i18n';
import { makeStyles, palette } from '../../theme/theme';
import { CheckInPost } from '../CommunityFeed';
import Icon from '../Icon';
import { SkeletonList, TrainingCardSkeleton } from '../Skeleton';

/** The Treinos tab of a profile: the person's public sessions, newest first. */
export default function ProfileActivities({
  userId,
  isMe,
  onOpen,
  onLog,
}: {
  userId: number;
  isMe: boolean;
  onOpen: (item: FeedItem) => void;
  /** Your own empty profile: log the first training. */
  onLog?: () => void;
}) {
  // Under 'communityFeed' so liking a card here updates it everywhere.
  const feed = useInfiniteQuery({
    queryKey: ['communityFeed', 'user', userId],
    queryFn: ({ pageParam }) => getUserFeed(userId, pageParam),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  if (feed.isLoading) {
    return <SkeletonList count={2}>{() => <TrainingCardSkeleton />}</SkeletonList>;
  }
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  if (items.length === 0) {
    return (
      <View style={styles.empty}>
        <Icon name="karate" size={34} color={palette.textSecondary} />
        <Text style={styles.emptyText}>{isMe ? t('profile.activities.emptyMe') : t('profile.activities.empty')}</Text>
        {isMe && onLog && (
          <Pressable style={styles.logBtn} onPress={onLog} accessibilityRole="button">
            <Icon name="plus" size={16} color="#fff" />
            <Text style={styles.logText}>{t('home.logTraining')}</Text>
          </Pressable>
        )}
      </View>
    );
  }
  return (
    <View style={styles.list}>
      {items.map((it) => (
        <CheckInPost key={it.checkInId} item={it} onPressAuthor={() => undefined} onOpen={onOpen} />
      ))}
      {feed.hasNextPage &&
        (feed.isFetchingNextPage ? (
          <ActivityIndicator color={palette.primary} style={{ marginVertical: 12 }} />
        ) : (
          <Pressable style={styles.more} onPress={() => feed.fetchNextPage()} accessibilityRole="button">
            <Text style={styles.moreText}>{t('profile.seeMore')}</Text>
            <Icon name="chevron-down" size={16} color={palette.primary} />
          </Pressable>
        ))}
    </View>
  );
}

const styles = makeStyles(() => ({
  list: {},
  empty: { alignItems: 'center', gap: 10, paddingVertical: 36, paddingHorizontal: 24 },
  emptyText: { color: palette.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  logBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: palette.primary,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    marginTop: 4,
  },
  logText: { color: '#fff', fontWeight: 'bold', fontSize: 13 },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 10 },
  moreText: { color: palette.primary, fontSize: 12, fontWeight: '600' },
}));
