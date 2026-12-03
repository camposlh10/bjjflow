import { LinearGradient } from 'expo-linear-gradient';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from 'react-native-paper';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { Match, Player, perspective } from '../../api/compete';
import type { FeedItem, TrainingDay } from '../../api/feed';
import { resolveMediaUrl } from '../../api/posts';
import { rankBarColorFor } from '../../constants/belts';
import { submissionStyle } from '../../constants/submissions';
import { t, tf } from '../../i18n';
import BeltVisual from '../BeltVisual';
import BrandMark from '../BrandMark';
import Icon from '../Icon';
import { sessionLabel } from '../TrainingCard';
import { firstName, signed } from '../compete/MatchParts';
import { WEEKS, Week, addDays, formatTime, iso, months } from '../profile/ProfileProgress';

/*
 * The pictures people post to their stories, Strava style. Each is laid out at 360pt
 * wide and saved at 3× (1080px). They are always drawn in the dark brand colours,
 * whatever the app theme, so they look the same on Instagram. "Sticker" ones have no
 * background at all: a PNG with transparency to place over your own photo.
 */

export const CARD_W = 360;
export const STORY_H = 640;
/** The stat block alone: small, so it's easy to place and resize on a story. */
export const STICKER_H = 200;

const RED = '#E63946';
const BG = '#0D0D10';
const INK = '#FFFFFF';
const DIM = 'rgba(255,255,255,0.7)';

function dateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${months()[m - 1]} ${y}`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

function CardAvatar({ name, url, size }: { name: string; url: string | null; size: number }) {
  return url ? (
    <Image source={{ uri: resolveMediaUrl(url) }} style={{ width: size, height: size, borderRadius: size / 2 }} />
  ) : (
    <View style={[s.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[s.avatarText, { fontSize: size * 0.38 }]}>{initials(name)}</Text>
    </View>
  );
}

function Brand({ size = 18 }: { size?: number }) {
  return (
    <View style={s.brand}>
      <BrandMark size={size} ink={INK} />
      <Text style={[s.brandText, { fontSize: size * 0.95 }]}>BJJ FLOW</Text>
    </View>
  );
}

type Stat = { label: string; value: string };

/**
 * The stat block, as Strava draws it over a photo: the wordmark centred on top, then
 * rows of three columns, each a small label over a bold value, left aligned. Drawn
 * column by column so each column is as wide as its longest value and still lines up.
 */
function StatBlock({ stats }: { stats: Stat[] }) {
  const cols: Stat[][] = [[], [], []];
  stats.forEach((st, i) => cols[i % 3].push(st));
  return (
    <View style={s.block}>
      <View style={s.wordmark}>
        <BrandMark size={22} ink={INK} />
        <Text style={[s.wordmarkText, s.shadow]}>BJJ FLOW</Text>
      </View>
      <View style={s.grid}>
        {cols.map((col, c) => (
          <View key={c} style={s.gridCol}>
            {col.map((st) => (
              <View key={st.label} style={s.gridCell}>
                <Text style={[s.gridLabel, s.shadow]} numberOfLines={1}>
                  {st.label}
                </Text>
                <Text style={[s.gridValue, s.shadow]} numberOfLines={1}>
                  {st.value}
                </Text>
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

// ─── Trainings ─────────────────────────────────────────────────────────────

function trainingStats(item: FeedItem) {
  return [
    { label: t('share.duration'), value: item.durationMinutes ? formatTime(item.durationMinutes) : '—' },
    { label: t('share.landed'), value: String(item.landed ?? 0) },
    { label: t('share.conceded'), value: String(item.conceded ?? 0) },
  ];
}

function finishesOf(item: FeedItem) {
  return (item.submissions ?? []).filter((x) => x.direction === 'HIT').slice(0, 3);
}

/** Six numbers of a training for the stat block. */
function trainingGrid(item: FeedItem): Stat[] {
  const top = finishesOf(item)[0];
  const [, m, d] = item.date.split('-').map(Number);
  return [
    ...trainingStats(item),
    { label: t('share.type'), value: sessionLabel(item.sessionType) },
    { label: t('share.date'), value: `${d} ${months()[m - 1].toLowerCase()}` },
    {
      label: t('share.highlight'),
      value: top ? submissionStyle(top.submission).label + (top.count > 1 ? ` ×${top.count}` : '') : '—',
    },
  ];
}

/** The stat block on a transparent background, to place over your own photo. */
export function TrainingSticker({ item }: { item: FeedItem }) {
  return (
    <View style={[s.sticker, { height: STICKER_H }]}>
      <StatBlock stats={trainingGrid(item)} />
    </View>
  );
}

/** The training's own photo, full screen, with the stat block floating over it. */
export function TrainingPhotoStory({ item }: { item: FeedItem }) {
  return (
    <View style={[s.story, { backgroundColor: BG }]}>
      {item.photoUrl && <Image source={{ uri: resolveMediaUrl(item.photoUrl) }} style={StyleSheet.absoluteFill} resizeMode="cover" />}
      {/* A light veil so white text reads on bright photos. */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.18)' }]} />
      <View style={s.photoBlock}>
        <StatBlock stats={trainingGrid(item)} />
      </View>
    </View>
  );
}

/** A dark brand card: who trained, the numbers, the finishes and the notes. */
export function TrainingCardStory({ item }: { item: FeedItem }) {
  const finishes = finishesOf(item);
  const belt = item.author.belt;
  return (
    <LinearGradient colors={['#2A0B10', BG, BG]} locations={[0, 0.45, 1]} style={s.story}>
      <View style={s.storyPad}>
        <Brand />
        <View style={{ flex: 1 }} />
        <View style={s.cardHead}>
          <View style={s.ring}>
            <CardAvatar name={item.author.displayName} url={item.author.avatarUrl} size={88} />
          </View>
          <Text style={s.cardName} numberOfLines={1}>
            {item.author.displayName}
          </Text>
          {belt && (
            <View style={{ width: 70 }}>
              <BeltVisual color={belt.colorHex} rankBarColor={rankBarColorFor(belt.slug)} stripes={belt.stripes} height={12} />
            </View>
          )}
        </View>
        <Text style={s.kicker}>
          {sessionLabel(item.sessionType).toUpperCase()} · {dateLabel(item.date)}
        </Text>
        <View style={s.panel}>
          {trainingStats(item).map((st, i) => (
            <View key={st.label} style={[s.panelStat, i > 0 && s.panelDivider]}>
              <Text style={s.panelValue} numberOfLines={1} adjustsFontSizeToFit>
                {st.value}
              </Text>
              <Text style={s.panelLabel}>{st.label}</Text>
            </View>
          ))}
        </View>
        {finishes.length > 0 && (
          <View style={s.chips}>
            {finishes.map((f) => {
              const st = submissionStyle(f.submission);
              return (
                <View key={f.submission} style={s.chip}>
                  <View style={[s.chipDot, { backgroundColor: st.color }]} />
                  <Text style={s.chipText}>
                    {st.label}
                    {f.count > 1 ? ` ×${f.count}` : ''}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
        {item.notes ? (
          <Text style={s.notes} numberOfLines={3}>
            “{item.notes}”
          </Text>
        ) : null}
        <View style={{ flex: 1 }} />
        <Text style={s.footer}>bjjflow</Text>
      </View>
    </LinearGradient>
  );
}

// ─── Progress ──────────────────────────────────────────────────────────────

export type ProgressData = {
  name: string;
  avatarUrl: string | null;
  streak: number;
  weeks: Week[];
  days: TrainingDay[];
  today: Date;
};

function weekStats(w: Week) {
  return [
    { label: t('home.week.sessions'), value: String(w.sessions) },
    { label: t('profile.progress.time'), value: formatTime(w.minutes) },
    { label: t('profile.progress.days'), value: String(w.days) },
  ];
}

/** Trainings per week over the past 12 weeks, with month names under it. */
function ShareChart({
  weeks,
  width,
  height,
  line,
  grid,
  dotFill,
  label,
}: {
  weeks: Week[];
  width: number;
  height: number;
  line: string;
  grid: string;
  dotFill: string;
  label: string;
}) {
  const pad = 8;
  const top = Math.max(2, Math.ceil(Math.max(...weeks.map((w) => w.sessions)) / 2) * 2);
  const x = (i: number) => pad + ((width - pad * 2) * i) / (WEEKS - 1);
  const y = (v: number) => pad + (height - pad * 2) * (1 - v / top);
  const m = months();
  const ticks = weeks.flatMap((w, i) => {
    const end = addDays(w.start, 6);
    const first = w.start.getDate() === 1 ? w.start : end.getMonth() !== w.start.getMonth() ? end : null;
    return first && i > 0 ? [{ i, label: m[first.getMonth()] }] : [];
  });
  const last = weeks.length - 1;
  return (
    <View>
      <Svg width={width} height={height}>
        {[0, top / 2, top].map((v) => (
          <Line key={v} x1={pad} x2={width - pad} y1={y(v)} y2={y(v)} stroke={grid} strokeWidth={v === 0 ? 1.2 : 0.7} />
        ))}
        <Polyline
          points={weeks.map((w, i) => `${x(i)},${y(w.sessions)}`).join(' ')}
          fill="none"
          stroke={line}
          strokeWidth={3}
          strokeLinejoin="round"
        />
        {weeks.map((w, i) => (
          <Circle
            key={i}
            cx={x(i)}
            cy={y(w.sessions)}
            r={i === last ? 6 : 4}
            fill={i === last ? line : dotFill}
            stroke={line}
            strokeWidth={2}
          />
        ))}
      </Svg>
      <View style={{ height: 16, marginTop: 4 }}>
        {ticks.map(({ i, label: l }) => (
          <Text key={i} style={[s.tick, { left: x(i) - 20, color: label }]}>
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** This month as dots: trained days filled. */
function MonthDots({ days, today, size = 12 }: { days: TrainingDay[]; today: Date; size?: number }) {
  const trained = new Set(days.map((d) => d.date));
  const y = today.getFullYear();
  const mo = today.getMonth();
  const lead = (new Date(y, mo, 1).getDay() + 6) % 7;
  const n = new Date(y, mo + 1, 0).getDate();
  const todayIso = iso(today);
  const cell = size + 8;
  return (
    <View style={{ width: cell * 7, flexDirection: 'row', flexWrap: 'wrap' }}>
      {Array.from({ length: lead }, (_, i) => (
        <View key={`b${i}`} style={{ width: cell, height: cell }} />
      ))}
      {Array.from({ length: n }, (_, i) => {
        const d = iso(new Date(y, mo, i + 1));
        const on = trained.has(d);
        return (
          <View key={d} style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center' }}>
            <View
              style={{
                width: size,
                height: size,
                borderRadius: size / 2,
                borderWidth: d === todayIso && !on ? 1.5 : 1,
                borderColor: on ? RED : d === todayIso ? INK : 'rgba(255,255,255,0.28)',
                backgroundColor: on ? RED : 'transparent',
                opacity: d > todayIso ? 0.5 : 1,
              }}
            />
          </View>
        );
      })}
    </View>
  );
}

/** This week, the streak, this month and the past 12 weeks, as a transparent stat block. */
export function ProgressSticker({ data }: { data: ProgressData }) {
  const week = data.weeks[data.weeks.length - 1];
  const month = new Set(data.days.filter((d) => d.date.startsWith(iso(data.today).slice(0, 7))).map((d) => d.date)).size;
  const total = data.weeks.reduce((n, w) => n + w.sessions, 0);
  const days = (n: number) => (n === 1 ? t('share.oneDay') : tf('share.nDays', { n }));
  return (
    <View style={[s.sticker, { height: STICKER_H }]}>
      <StatBlock
        stats={[
          ...weekStats(week),
          { label: t('share.streak'), value: days(data.streak) },
          { label: t('profile.progress.thisMonth'), value: days(month) },
          { label: t('share.weeks12'), value: tf('share.nTrainings', { n: total }) },
        ]}
      />
    </View>
  );
}

/** A dark brand card: this week, the 12-week line, the streak with this month's days. */
export function ProgressCardStory({ data }: { data: ProgressData }) {
  const week = data.weeks[data.weeks.length - 1];
  const count = new Set(data.days.filter((d) => d.date.startsWith(iso(data.today).slice(0, 7))).map((d) => d.date)).size;
  return (
    <LinearGradient colors={['#2A0B10', BG, BG]} locations={[0, 0.45, 1]} style={s.story}>
      <View style={s.storyPad}>
        <Brand />
        <View style={s.authorRow}>
          <CardAvatar name={data.name} url={data.avatarUrl} size={40} />
          <Text style={[s.authorName, { fontSize: 18 }]} numberOfLines={1}>
            {data.name}
          </Text>
        </View>
        <View style={s.panelBlock}>
          <Text style={s.blockTitle}>{t('home.week.title')}</Text>
          <View style={s.statRow}>
            {weekStats(week).map((st) => (
              <View key={st.label} style={s.rowStat}>
                <Text style={s.rowLabel}>{st.label}</Text>
                <Text style={s.rowValue}>{st.value}</Text>
              </View>
            ))}
          </View>
          <Text style={s.chartCaptionLeft}>{t('profile.progress.past12')}</Text>
          <ShareChart
            weeks={data.weeks}
            width={288}
            height={104}
            line={RED}
            grid="rgba(255,255,255,0.14)"
            dotFill={BG}
            label={DIM}
          />
        </View>
        <View style={[s.panelBlock, s.streakBlock]}>
          <View style={{ alignItems: 'center', flex: 1 }}>
            <View>
              <Icon name="fire" size={66} color={RED} fill={RED} strokeWidth={1.5} />
              <Text style={s.flameNum}>{data.streak}</Text>
            </View>
            <Text style={s.flameUnit}>{data.streak === 1 ? t('profile.progress.day') : t('profile.progress.daysUnit')}</Text>
          </View>
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Text style={s.monthCaption}>{tf('share.monthDays', { n: count })}</Text>
            <MonthDots days={data.days} today={data.today} size={10} />
          </View>
        </View>
        <View style={{ flex: 1 }} />
        <Text style={s.footer}>bjjflow</Text>
      </View>
    </LinearGradient>
  );
}

// ─── Duels ─────────────────────────────────────────────────────────────────

/** The duel sticker's height: the score, both people and the result. */
export const DUEL_H = 300;

/** Rounds won of "first to 3", as three dots. */
function Pips({ won, color }: { won: number; color: string }) {
  return (
    <View style={s.pips}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[s.pip, i < won && { backgroundColor: color, borderColor: color }]} />
      ))}
    </View>
  );
}

function DuelPlayer({ player, rounds, winner }: { player: Player; rounds: number; winner: boolean }) {
  const size = winner ? 64 : 54;
  const ring = winner ? 3 : 2;
  return (
    <View style={s.duelPlayer}>
      <View
        style={{
          borderRadius: size,
          borderWidth: ring,
          borderColor: winner ? RED : 'rgba(255,255,255,0.4)',
        }}>
        <CardAvatar name={player.displayName} url={player.avatarUrl} size={size - ring * 2} />
      </View>
      <Text style={[s.duelName, s.shadow]} numberOfLines={1}>
        {firstName(player)}
      </Text>
      <Pips won={Math.min(rounds, 3)} color={winner ? RED : INK} />
    </View>
  );
}

/**
 * A finished duel on a transparent background, to place over your own photo: both
 * people (the winner ringed in red), the rounds score, who won and the rating it moved.
 */
export function DuelSticker({ match }: { match: Match }) {
  const side = perspective(match);
  const winner = side.result === 'LOST' ? side.them : side.me;
  const headline =
    side.result === 'DRAW'
      ? t('compete.story.draw')
      : side.result
        ? `${firstName(winner)} ${t('compete.story.wonTheMatch')}`
        : null;
  const sub = [
    side.myDelta != null ? tf('compete.result.ratingChange', { delta: signed(side.myDelta) }) : null,
    match.roundsPlayed ? tf('share.duel.rounds', { n: match.roundsPlayed }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={[s.sticker, { height: DUEL_H }]}>
      <View style={s.duel}>
        <Text style={[s.duelKicker, s.shadow]}>
          {`${t('compete.match.title')} · ${t('compete.match.firstTo3')}`.toUpperCase()}
        </Text>
        <View style={s.duelBoard}>
          <DuelPlayer player={side.me} rounds={side.myRounds} winner={side.result === 'WON'} />
          <View style={s.duelScore}>
            <Text style={[s.duelNum, s.shadow]}>{side.myRounds}</Text>
            <Text style={[s.duelX, s.shadow]}>×</Text>
            <Text style={[s.duelNum, s.shadow]}>{side.theirRounds}</Text>
          </View>
          <DuelPlayer player={side.them} rounds={side.theirRounds} winner={side.result === 'LOST'} />
        </View>
        {headline && (
          <Text style={[s.duelHeadline, s.shadow]} numberOfLines={1}>
            {headline}
          </Text>
        )}
        {sub ? <Text style={[s.duelSub, s.shadow]}>{sub}</Text> : null}
        <View style={[s.wordmark, { gap: 8, marginTop: 6 }]}>
          <BrandMark size={16} ink={INK} />
          <Text style={[s.wordmarkText, { fontSize: 17 }, s.shadow]}>BJJ FLOW</Text>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  shadow: { textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 },
  sticker: { width: CARD_W, alignItems: 'center', justifyContent: 'center' },
  block: { alignItems: 'center', gap: 16 },
  wordmark: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  wordmarkText: { color: INK, fontSize: 24, fontWeight: '900', letterSpacing: 1 },
  duel: { alignItems: 'center', gap: 12 },
  duelKicker: { color: INK, fontSize: 12, fontWeight: '700', letterSpacing: 2 },
  duelBoard: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  duelPlayer: { alignItems: 'center', gap: 7, width: 84 },
  duelName: { color: INK, fontSize: 15, fontWeight: '800', maxWidth: 84 },
  duelScore: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  duelNum: { color: INK, fontSize: 64, fontWeight: '800', lineHeight: 70 },
  duelX: { color: DIM, fontSize: 30, fontWeight: '700' },
  duelHeadline: { color: INK, fontSize: 19, fontWeight: '800', marginTop: 4 },
  duelSub: { color: DIM, fontSize: 13, fontWeight: '600' },
  pips: { flexDirection: 'row', gap: 5 },
  pip: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.4)' },
  grid: { flexDirection: 'row', gap: 22, maxWidth: CARD_W - 24 },
  gridCol: { gap: 10, flexShrink: 1, maxWidth: 140 },
  gridCell: {},
  gridLabel: { color: INK, fontSize: 12, fontWeight: '600' },
  gridValue: { color: INK, fontSize: 19, fontWeight: '800', marginTop: 1 },
  photoBlock: { position: 'absolute', left: 0, right: 0, top: '24%', alignItems: 'center' },
  story: { width: CARD_W, height: STORY_H, overflow: 'hidden' },
  storyPad: { flex: 1, padding: 24, gap: 14 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandText: { color: INK, fontWeight: '900', letterSpacing: 2 },
  kicker: { color: INK, fontSize: 13, fontWeight: '800', letterSpacing: 1.5, textAlign: 'center' },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorName: { color: INK, fontSize: 16, fontWeight: 'bold', flexShrink: 1 },
  statRow: { flexDirection: 'row', gap: 24 },
  rowStat: { gap: 2 },
  rowLabel: { color: DIM, fontSize: 12 },
  rowValue: { color: INK, fontSize: 24, fontWeight: '900' },
  avatarFallback: { backgroundColor: RED, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: INK, fontWeight: 'bold' },
  cardHead: { alignItems: 'center', gap: 10 },
  ring: { padding: 3, borderRadius: 999, borderWidth: 2, borderColor: RED },
  cardName: { color: INK, fontSize: 22, fontWeight: '900' },
  panel: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 18,
    paddingVertical: 16,
    marginTop: 4,
  },
  panelStat: { flex: 1, alignItems: 'center', gap: 2 },
  panelDivider: { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.12)' },
  panelValue: { color: INK, fontSize: 22, fontWeight: '900' },
  panelLabel: { color: DIM, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  chipDot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { color: INK, fontSize: 12, fontWeight: '700' },
  notes: { color: DIM, fontSize: 14, fontStyle: 'italic', textAlign: 'center', lineHeight: 20 },
  footer: { color: 'rgba(255,255,255,0.45)', fontSize: 12, fontWeight: '700', letterSpacing: 2, textAlign: 'center' },
  chartCaptionLeft: { color: DIM, fontSize: 12, marginTop: 6 },
  tick: { position: 'absolute', width: 40, textAlign: 'center', fontSize: 10, fontWeight: '700' },
  panelBlock: { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 18, padding: 16, gap: 10 },
  blockTitle: { color: INK, fontSize: 17, fontWeight: 'bold' },
  streakBlock: { flexDirection: 'row', alignItems: 'center' },
  flameNum: { position: 'absolute', left: 0, right: 0, top: 24, textAlign: 'center', color: INK, fontSize: 22, fontWeight: '900' },
  flameUnit: { color: RED, fontSize: 16, fontWeight: 'bold' },
  monthCaption: { color: DIM, fontSize: 11 },
});
