import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { TrainingDay, getUserTrainingDays } from '../../api/feed';
import { t, tf } from '../../i18n';
import { makeStyles, palette } from '../../theme/theme';
import Icon from '../Icon';
import { CardSkeleton } from '../Skeleton';

/*
 * The Progresso tab of a profile (Strava's "Progress"): this week's numbers with a
 * line of the past 12 weeks under them, then the streak with this month's calendar.
 */

export const WEEKS = 12;
const TYPES = ['GI', 'NOGI', 'OPEN_MAT'] as const;
export type Filter = 'ALL' | (typeof TYPES)[number];

/** YYYY-MM-DD of a local date. */
export function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function mondayOf(d: Date): Date {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function months(): string[] {
  return t('profile.progress.months').split(',');
}

/** "1h 30m", "45m", "0m". */
export function formatTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export type Week = { start: Date; sessions: number; minutes: number; days: number };

export function buildWeeks(days: TrainingDay[], filter: Filter, thisMonday: Date): Week[] {
  const weeks: Week[] = Array.from({ length: WEEKS }, (_, i) => ({
    start: addDays(thisMonday, (i - (WEEKS - 1)) * 7),
    sessions: 0,
    minutes: 0,
    days: 0,
  }));
  const first = weeks[0].start.getTime();
  const seen = new Set<string>();
  for (const d of days) {
    if (filter !== 'ALL' && d.sessionType !== filter) continue;
    const [y, mo, da] = d.date.split('-').map(Number);
    // Whole days (rounded: a clock change makes one day 23 or 25 hours long).
    const dayIndex = Math.round((new Date(y, mo - 1, da).getTime() - first) / 86400000);
    const idx = Math.floor(dayIndex / 7);
    if (idx < 0 || idx >= WEEKS) continue;
    const w = weeks[idx];
    w.sessions += 1;
    w.minutes += d.durationMinutes ?? 0;
    if (!seen.has(d.date)) {
      seen.add(d.date);
      w.days += 1;
    }
  }
  return weeks;
}

export default function ProfileProgress({
  userId,
  streak,
  onOpenMonth,
  onShare,
}: {
  userId: number;
  /** Days in a row, from the profile. */
  streak: number;
  /** "Este mês ›": the full calendar (your own Progresso tab). */
  onOpenMonth?: () => void;
  /** Your own profile: share a picture of your progress. */
  onShare?: () => void;
}) {
  const today = new Date();
  const thisMonday = mondayOf(today);
  const firstWeek = addDays(thisMonday, -(WEEKS - 1) * 7);
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  const from = iso(firstWeek < monthStart ? firstWeek : monthStart);

  const days = useQuery({
    queryKey: ['userTrainingDays', userId, from],
    queryFn: () => getUserTrainingDays(userId, from),
  });

  if (days.isLoading) {
    return (
      <View style={{ gap: 14 }}>
        <CardSkeleton height={300} />
        <CardSkeleton height={170} />
      </View>
    );
  }
  const list = days.data ?? [];
  return (
    <View style={{ gap: 14 }}>
      <WeekCard days={list} thisMonday={thisMonday} onShare={onShare} />
      <StreakCard days={list} streak={streak} today={today} onOpenMonth={onOpenMonth} />
    </View>
  );
}

function WeekCard({ days, thisMonday, onShare }: { days: TrainingDay[]; thisMonday: Date; onShare?: () => void }) {
  const [filter, setFilter] = useState<Filter>('ALL');
  const [selected, setSelected] = useState(WEEKS - 1);
  const types = TYPES.filter((ty) => days.some((d) => d.sessionType === ty));
  const weeks = buildWeeks(days, filter, thisMonday);
  const week = weeks[selected];

  const title =
    selected === WEEKS - 1
      ? t('home.week.title')
      : (() => {
          const end = addDays(week.start, 6);
          const m = months();
          return `${week.start.getDate()} ${m[week.start.getMonth()]} – ${end.getDate()} ${m[end.getMonth()]}`;
        })();

  return (
    <View style={styles.card}>
      {types.length > 0 && (
        <View style={styles.chips}>
          {(['ALL', ...types] as Filter[]).map((f) => {
            const on = filter === f;
            return (
              <Pressable
                key={f}
                onPress={() => setFilter(f)}
                style={[styles.chip, on && styles.chipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}>
                {f === 'ALL' && <Icon name="karate" size={14} color={on ? palette.primary : palette.textPrimary} />}
                <Text style={[styles.chipText, on && styles.chipTextOn]}>
                  {f === 'ALL' ? t('profile.progress.all') : t(`checkin.type.${f}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <View style={styles.titleRow}>
        <Text style={styles.cardTitle}>{title}</Text>
        {onShare && (
          <Pressable onPress={onShare} hitSlop={8} accessibilityRole="button" accessibilityLabel={t('share.title')}>
            <Icon name="share-outline" size={20} color={palette.textSecondary} />
          </Pressable>
        )}
      </View>
      <View style={styles.stats}>
        <Stat label={t('home.week.sessions')} value={String(week.sessions)} />
        <Stat label={t('profile.progress.time')} value={formatTime(week.minutes)} />
        <Stat label={t('profile.progress.days')} value={String(week.days)} />
      </View>

      <Text style={styles.chartLabel}>{t('profile.progress.past12')}</Text>
      <WeekChart weeks={weeks} selected={selected} onSelect={setSelected} />
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const CHART_H = 120;
const AXIS_W = 30;
const PAD = 8;

/** Sessions per week as a line; tap a week to see its numbers above. */
function WeekChart({ weeks, selected, onSelect }: { weeks: Week[]; selected: number; onSelect: (i: number) => void }) {
  const [width, setWidth] = useState(0);
  const max = Math.max(...weeks.map((w) => w.sessions));
  const top = Math.max(2, Math.ceil(max / 2) * 2);
  const plotW = Math.max(0, width - AXIS_W - PAD * 2);
  const x = (i: number) => PAD + (plotW * i) / (WEEKS - 1);
  const y = (v: number) => PAD + (CHART_H - PAD * 2) * (1 - v / top);
  const m = months();

  // One invisible tap target per week, centred on its point.
  const colW = plotW / (WEEKS - 1);

  // Month names under the week that holds each month's 1st (the first week is skipped:
  // its label would hang off the left edge).
  const monthTicks = weeks.flatMap((w, i) => {
    const end = addDays(w.start, 6);
    const first = w.start.getDate() === 1 ? w.start : end.getMonth() !== w.start.getMonth() ? end : null;
    return first && i > 0 ? [{ i, label: m[first.getMonth()] }] : [];
  });

  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <View style={{ height: CHART_H }}>
          {width > 0 && (
            <Svg width={width} height={CHART_H}>
              {[0, top / 2, top].map((v) => (
                <Line
                  key={v}
                  x1={PAD}
                  x2={PAD + plotW}
                  y1={y(v)}
                  y2={y(v)}
                  stroke={palette.outline}
                  strokeWidth={v === 0 ? 1 : 0.6}
                />
              ))}
              <Line
                x1={x(selected)}
                x2={x(selected)}
                y1={y(weeks[selected].sessions)}
                y2={y(0)}
                stroke={palette.textPrimary}
                strokeWidth={2}
              />
              <Polyline
                points={weeks.map((w, i) => `${x(i)},${y(w.sessions)}`).join(' ')}
                fill="none"
                stroke={palette.primary}
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
              {weeks.map((w, i) =>
                i === selected ? (
                  <Circle key={i} cx={x(i)} cy={y(w.sessions)} r={9} fill={palette.primary + '55'} />
                ) : null,
              )}
              {weeks.map((w, i) => (
                <Circle
                  key={`d${i}`}
                  cx={x(i)}
                  cy={y(w.sessions)}
                  r={i === selected ? 5 : 4}
                  fill={i === selected ? palette.primary : palette.surface}
                  stroke={palette.primary}
                  strokeWidth={2}
                />
              ))}
            </Svg>
          )}
          {[top, top / 2, 0].map((v) => (
            <Text key={v} style={[styles.axis, { top: y(v) - 8 }]}>
              {v}
            </Text>
          ))}
          {width > 0 &&
            weeks.map((w, i) => (
              <Pressable
                key={`t${i}`}
                onPress={() => onSelect(i)}
                style={[styles.hit, { left: x(i) - colW / 2, width: colW }]}
                accessibilityRole="button"
                accessibilityLabel={tf('profile.progress.weekA11y', {
                  date: `${w.start.getDate()} ${m[w.start.getMonth()]}`,
                  n: w.sessions,
                })}
              />
            ))}
      </View>
      <View style={styles.monthRow}>
        {monthTicks.map(({ i, label }) => (
          <Text key={i} style={[styles.month, { left: x(i) - 20 }]}>
            {label}
          </Text>
        ))}
      </View>
    </View>
  );
}

function StreakCard({
  days,
  streak,
  today,
  onOpenMonth,
}: {
  days: TrainingDay[];
  streak: number;
  today: Date;
  onOpenMonth?: () => void;
}) {
  const trained = new Set(days.map((d) => d.date));
  const year = today.getFullYear();
  const month = today.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const todayIso = iso(today);
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => iso(new Date(year, month, i + 1))),
  ];
  const count = [...trained].filter((d) => d.startsWith(todayIso.slice(0, 7))).length;

  return (
    <View style={styles.card}>
      <View style={styles.streakHead}>
        <Text style={styles.cardTitle}>{t('profile.metrics.streak')}</Text>
        <Pressable
          style={styles.monthLink}
          onPress={onOpenMonth}
          disabled={!onOpenMonth}
          accessibilityRole={onOpenMonth ? 'button' : undefined}>
          <Text style={styles.monthLinkText}>{t('profile.progress.thisMonth')}</Text>
          {onOpenMonth && <Icon name="chevron-right" size={16} color={palette.textSecondary} />}
        </Pressable>
      </View>
      <View style={styles.streakBody}>
        <View style={styles.flameWrap} accessible accessibilityLabel={tf('home.streak.a11y', { n: streak })}>
          <View>
            <Icon name="fire" size={74} color={palette.primary} fill={palette.primary} strokeWidth={1.5} />
            <Text style={styles.flameNum}>{streak}</Text>
          </View>
          <Text style={styles.flameUnit}>{streak === 1 ? t('profile.progress.day') : t('profile.progress.daysUnit')}</Text>
        </View>
        <View style={styles.calendar}>
          <View style={styles.grid} accessible accessibilityLabel={tf('profile.progress.monthA11y', { n: count })}>
            {cells.map((d, i) => {
              if (!d) return <View key={i} style={styles.cell} />;
              const on = trained.has(d);
              const isToday = d === todayIso;
              const future = d > todayIso;
              return (
                <View key={i} style={styles.cell}>
                  <View
                    style={[
                      styles.dot,
                      on && styles.dotOn,
                      isToday && !on && styles.dotToday,
                      future && styles.dotFuture,
                    ]}
                  />
                </View>
              );
            })}
          </View>
        </View>
      </View>
    </View>
  );
}

const CELL = 18;

const styles = makeStyles(() => ({
  card: { backgroundColor: palette.surface, borderRadius: 16, padding: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: palette.outline,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipOn: { borderColor: palette.primary },
  chipText: { color: palette.textPrimary, fontSize: 13, fontWeight: '600' },
  chipTextOn: { color: palette.primary },
  cardTitle: { color: palette.textPrimary, fontSize: 17, fontWeight: 'bold' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  stats: { flexDirection: 'row', gap: 22, marginTop: 12, marginBottom: 18 },
  stat: { gap: 2 },
  statLabel: { color: palette.textSecondary, fontSize: 12 },
  statValue: { color: palette.textPrimary, fontSize: 19, fontWeight: 'bold' },
  chartLabel: { color: palette.textSecondary, fontSize: 12, marginBottom: 6 },
  axis: { position: 'absolute', right: 0, width: AXIS_W - 4, textAlign: 'right', color: palette.textSecondary, fontSize: 11 },
  hit: { position: 'absolute', top: 0, bottom: 0 },
  monthRow: { height: 18, marginTop: 4 },
  month: { position: 'absolute', width: 40, textAlign: 'center', color: palette.textSecondary, fontSize: 11, fontWeight: '600' },
  streakHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  monthLink: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  monthLinkText: { color: palette.textSecondary, fontSize: 12 },
  streakBody: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  flameWrap: { flex: 1, alignItems: 'center' },
  flameNum: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 28,
    textAlign: 'center',
    color: '#fff',
    fontSize: 24,
    fontWeight: '900',
  },
  flameUnit: { color: palette.primary, fontSize: 18, fontWeight: 'bold', marginTop: -2 },
  calendar: { flex: 1.3, alignItems: 'flex-end' },
  grid: { width: CELL * 7, flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: CELL, height: CELL, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 1, borderColor: palette.outline },
  dotOn: { backgroundColor: palette.primary, borderColor: palette.primary },
  dotToday: { borderColor: palette.textPrimary, borderWidth: 1.5 },
  dotFuture: { opacity: 0.45 },
}));
