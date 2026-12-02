import { useState } from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, Share, View, useWindowDimensions } from 'react-native';
import { Text } from 'react-native-paper';

import type { Stats } from '../api/checkins';
import type { MatchList } from '../api/compete';
import { t, tf } from '../i18n';
import { makeStyles, palette } from '../theme/theme';
import Icon, { type IconName } from './Icon';
import Skeleton from './Skeleton';

type Props = {
  stats: Stats | undefined;
  matches: MatchList | undefined;
  /** Horizontal padding of the screen, so pages line up with the rest of it. */
  inset: number;
  onOpenProgress: () => void;
  onOpenCompete: () => void;
};

/** Monday → Sunday of the current week, as day-of-month numbers. */
function weekDates(): number[] {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i).getDate());
}

/**
 * The band at the top of Início: swipe between your streak, this week and
 * competing. Each page has a title, one action at the right and its content.
 */
export default function HomeCarousel({ stats, matches, inset, onOpenProgress, onOpenCompete }: Props) {
  const { width } = useWindowDimensions();
  const [page, setPage] = useState(0);

  // Follows the scroll as it happens, so the dots move mid-swipe like Strava's.
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = Math.round(e.nativeEvent.contentOffset.x / width);
    if (next !== page) setPage(next);
  };

  const pages = [
    <StreakPage key="streak" stats={stats} />,
    <WeekPage key="week" stats={stats} onOpen={onOpenProgress} />,
    <CompetePage key="compete" matches={matches} onOpen={onOpenCompete} />,
  ];

  return (
    <View style={[styles.band, { marginHorizontal: -inset }]}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={32}>
        {pages.map((content, i) => (
          <View key={i} style={{ width, paddingHorizontal: inset }}>
            {content}
          </View>
        ))}
      </ScrollView>
      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {pages.map((_, i) => (
          <View key={i} style={[styles.dot, i === page && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

function PageHead({ title, action, icon, onPress }: { title: string; action: string; icon?: IconName; onPress: () => void }) {
  return (
    <View style={styles.head}>
      <Text style={styles.title}>{title}</Text>
      <Pressable style={styles.pill} onPress={onPress} hitSlop={6} accessibilityRole="button">
        {icon && <Icon name={icon} size={16} color={palette.textPrimary} />}
        <Text style={styles.pillText}>{action}</Text>
      </Pressable>
    </View>
  );
}

function StreakPage({ stats }: { stats: Stats | undefined }) {
  const letters = t('progress.weekdaysShort')
    .split(',')
    .map((d) => d.charAt(0));
  const dates = weekDates();
  const todayIndex = (new Date().getDay() + 6) % 7;
  const streak = stats?.currentStreak ?? 0;
  const done = Array.isArray(stats?.weekDays) ? stats!.weekDays : [];

  const share = () =>
    Share.share({
      message:
        streak > 0
          ? streak === 1
            ? t('home.streak.shareText.one')
            : tf('home.streak.shareText.many', { n: streak })
          : t('home.streak.shareText.none'),
    }).catch(() => undefined);

  return (
    <View>
      <PageHead title={t('home.streak.title')} action={t('home.streak.share')} icon="share-outline" onPress={share} />
      {!stats ? (
        <Skeleton height={64} radius={14} />
      ) : (
        <View style={styles.streakRow}>
          <View style={styles.flame} accessibilityLabel={tf('home.streak.a11y', { n: streak })}>
            <Icon name="fire" size={46} color={palette.primary} fill={palette.primary + '40'} strokeWidth={2} />
            <Text style={styles.flameNumber}>{streak}</Text>
            <Text style={styles.flameLabel}>{streak === 1 ? t('home.hero.days.one') : t('home.hero.days.many')}</Text>
          </View>
          <View style={styles.week} accessibilityLabel={t('today.week.a11y')}>
            {letters.map((letter, i) => {
              const isDone = !!done[i];
              const isToday = i === todayIndex;
              const future = i > todayIndex;
              return (
                <View key={i} style={styles.day}>
                  <Text style={[styles.letter, isToday && styles.letterToday]}>{letter}</Text>
                  <View
                    style={[
                      styles.circle,
                      isDone && styles.circleDone,
                      isToday && !isDone && styles.circleToday,
                      future && styles.circleFuture,
                    ]}>
                    {isDone ? (
                      <Icon name="check" size={16} color={palette.onPrimary} strokeWidth={2.5} />
                    ) : (
                      <Text style={[styles.date, isToday && styles.dateToday]}>{dates[i]}</Text>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}
    </View>
  );
}

function WeekPage({ stats, onOpen }: { stats: Stats | undefined; onOpen: () => void }) {
  const goal = stats?.weeklyGoal ?? 0;
  const progress = stats?.weeklyProgress ?? 0;
  const ratio = goal > 0 ? Math.min(progress / goal, 1) : 0;
  return (
    <View>
      <PageHead title={t('home.week.title')} action={t('tabs.progress')} icon="chart-line" onPress={onOpen} />
      {!stats ? (
        <Skeleton height={64} radius={14} />
      ) : (
        <View style={styles.statsBlock}>
          <View style={styles.statRow}>
            <Stat label={t('home.week.sessions')} value={goal > 0 ? `${progress}/${goal}` : String(progress)} />
            <Stat label={t('home.week.minutes')} value={String(stats.weeklyMinutes ?? 0)} />
            {stats.weeklyCalories != null && <Stat label={t('home.week.kcal')} value={String(stats.weeklyCalories)} />}
          </View>
          {goal > 0 && (
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${ratio * 100}%` }]} />
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function CompetePage({ matches, onOpen }: { matches: MatchList | undefined; onOpen: () => void }) {
  const active = matches?.active.length ?? 0;
  const incoming = matches?.incoming.length ?? 0;
  return (
    <View>
      <PageHead title={t('compete.title')} action={t('home.compete.open')} icon="trophy" onPress={onOpen} />
      <Pressable style={styles.competeRow} onPress={onOpen} accessibilityRole="button">
        <View style={styles.statRow}>
          <Stat label={t('home.compete.active')} value={String(active)} />
          <Stat label={t('home.compete.incoming')} value={String(incoming)} highlight={incoming > 0} />
        </View>
        {active === 0 && incoming === 0 && <Text style={styles.hint}>{t('home.compete.none')}</Text>}
      </Pressable>
    </View>
  );
}

function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, highlight && { color: palette.primary }]}>{value}</Text>
    </View>
  );
}

const styles = makeStyles(() => ({
  band: {
    paddingTop: 14,
    paddingBottom: 10,
    borderTopWidth: 1,
    borderBottomWidth: 6,
    borderColor: palette.surface,
    marginBottom: 18,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 },
  title: { color: palette.textPrimary, fontSize: 16, fontWeight: '700' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: palette.outline,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pillText: { color: palette.textPrimary, fontSize: 13, fontWeight: '600' },
  streakRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 74 },
  flame: { width: 58, alignItems: 'center' },
  flameNumber: {
    position: 'absolute',
    top: 17,
    color: palette.textPrimary,
    fontSize: 15,
    fontWeight: 'bold',
  },
  flameLabel: { color: palette.primary, fontSize: 13, fontWeight: '700', marginTop: 2 },
  week: { flex: 1, flexDirection: 'row', justifyContent: 'space-between' },
  day: { alignItems: 'center', gap: 6 },
  letter: { color: palette.textSecondary, fontSize: 12, fontWeight: '600' },
  letterToday: { color: palette.textPrimary },
  circle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: palette.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleDone: { backgroundColor: palette.primary, borderColor: palette.primary },
  circleToday: { borderColor: palette.textPrimary, borderWidth: 2 },
  circleFuture: { opacity: 0.7 },
  date: { color: palette.textSecondary, fontSize: 13, fontWeight: '600' },
  dateToday: { color: palette.textPrimary, fontWeight: 'bold' },
  statsBlock: { minHeight: 74, justifyContent: 'center', gap: 12 },
  statRow: { flexDirection: 'row', gap: 28 },
  stat: { gap: 2 },
  statLabel: { color: palette.textSecondary, fontSize: 13 },
  statValue: { color: palette.textPrimary, fontSize: 22, fontWeight: 'bold' },
  bar: { height: 6, borderRadius: 3, backgroundColor: palette.surfaceVariant, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: palette.primary },
  competeRow: { minHeight: 74, justifyContent: 'center', gap: 8 },
  hint: { color: palette.textSecondary, fontSize: 13 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: palette.outline },
  dotActive: { backgroundColor: palette.textPrimary },
}));
