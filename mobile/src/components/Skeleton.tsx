import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DimensionValue, StyleProp, StyleSheet, View, ViewStyle, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  makeMutable,
  useAnimatedStyle,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { getActiveScheme, makeStyles, palette } from '../theme/theme';

/*
 * Loading placeholders shaped like the content they stand in for, with a band
 * of light sweeping across the whole screen (the LinkedIn / YouTube look):
 * every block on screen reads one shared clock and its own position, so the
 * shine passes through them together, left to right, as one wave.
 */

// 0 → 1 once per sweep, shared by every placeholder on screen.
const sweep = makeMutable(0);
let mounted = 0;

function useSweepClock() {
  useEffect(() => {
    if (mounted++ === 0) {
      sweep.value = 0;
      sweep.value = withRepeat(
        withDelay(250, withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) })),
        -1,
        false,
      );
    }
    return () => {
      if (--mounted === 0) cancelAnimation(sweep);
    };
  }, []);
}

/** Width of the shine, in screen pixels. */
const BAND = 180;

/** One placeholder block. */
export default function Skeleton({
  width = '100%',
  height,
  radius = 8,
  style,
}: {
  width?: DimensionValue;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  useSweepClock();
  const { width: screenWidth } = useWindowDimensions();
  const ref = useRef<View>(null);
  // Where this block sits on screen: the shine is placed relative to it.
  const [left, setLeft] = useState(0);
  const measure = useCallback(() => {
    ref.current?.measureInWindow((x) => {
      if (Number.isFinite(x)) setLeft(x);
    });
  }, []);

  const shine = useAnimatedStyle(() => ({
    transform: [{ translateX: -BAND + sweep.value * (screenWidth + BAND * 2) - left }],
  }));
  const light = getActiveScheme() === 'dark' ? 'rgba(255,255,255,0.075)' : 'rgba(255,255,255,0.75)';

  return (
    <View
      ref={ref}
      onLayout={measure}
      style={[{ width, height, borderRadius: radius }, styles.block, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants">
      <Animated.View style={[styles.shine, shine]} pointerEvents="none">
        <LinearGradient
          colors={['transparent', light, 'transparent']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.fill}
        />
      </Animated.View>
    </View>
  );
}

/** Repeats a placeholder `count` times with the given gap (a list that hasn't loaded). */
export function SkeletonList({
  count = 6,
  gap = 14,
  style,
  children,
}: {
  count?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
  children: (index: number) => React.ReactNode;
}) {
  return <View style={[{ gap }, style]}>{Array.from({ length: count }, (_, i) => <View key={i}>{children(i)}</View>)}</View>;
}

/** A list row: avatar (or a rank number), a name line and a detail line. Notifications, members, inbox, ranking. */
export function RowSkeleton({ avatar = 44, lines = 2, trailing, rank }: { avatar?: number; lines?: 1 | 2; trailing?: boolean; rank?: boolean }) {
  return (
    <View style={styles.row}>
      {rank && <Skeleton width={18} height={14} radius={4} />}
      <Skeleton width={avatar} height={avatar} radius={avatar / 2} />
      <View style={styles.lines}>
        <Skeleton width="58%" height={13} />
        {lines === 2 && <Skeleton width="36%" height={10} />}
      </View>
      {trailing && <Skeleton width={56} height={26} radius={13} />}
    </View>
  );
}

/** Strava-style training card placeholder for the Comunidade feed. */
export function TrainingCardSkeleton() {
  return (
    <View style={styles.card}>
      <RowSkeleton avatar={42} />
      <Skeleton width="40%" height={16} />
      <View style={styles.row}>
        <Skeleton width="28%" height={34} />
        <Skeleton width="28%" height={34} />
        <Skeleton width="28%" height={34} />
      </View>
      <Skeleton height={180} radius={12} />
    </View>
  );
}

/**
 * A post in the Início feed, drawn flat like the real one: author with belt and time,
 * the session line, a few words, an optional photo, "Ver treino" and the actions,
 * over a divider.
 */
export function FeedPostSkeleton({ photo = true }: { photo?: boolean }) {
  return (
    <View style={styles.feedPost}>
      <View style={styles.row}>
        <Skeleton width={44} height={44} radius={22} />
        <View style={styles.lines}>
          <Skeleton width="46%" height={15} />
          <View style={[styles.row, { gap: 8 }]}>
            <Skeleton width={34} height={9} radius={2} />
            <Skeleton width="24%" height={11} />
          </View>
        </View>
      </View>
      <Skeleton width="34%" height={12} />
      <View style={{ gap: 7 }}>
        <Skeleton width="90%" height={13} />
        <Skeleton width="64%" height={13} />
      </View>
      {photo && <Skeleton height={210} radius={12} />}
      <Skeleton width={92} height={13} />
      <View style={styles.row}>
        <Skeleton width={44} height={20} radius={10} />
        <Skeleton width={44} height={20} radius={10} />
        <View style={{ flex: 1 }} />
        <Skeleton width={22} height={20} radius={10} />
      </View>
    </View>
  );
}

/** Several feed posts, alternating with and without a photo. */
export function FeedSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View>
      {Array.from({ length: count }, (_, i) => (
        <FeedPostSkeleton key={i} photo={i % 2 === 0} />
      ))}
    </View>
  );
}

/** A gym wall post: author, a few lines of text and room for a photo. */
export function PostCardSkeleton({ image = true }: { image?: boolean }) {
  return (
    <View style={styles.card}>
      <RowSkeleton avatar={40} />
      <View style={{ gap: 7 }}>
        <Skeleton width="92%" height={12} />
        <Skeleton width="78%" height={12} />
        <Skeleton width="45%" height={12} />
      </View>
      {image && <Skeleton height={170} radius={12} />}
      <View style={styles.row}>
        <Skeleton width={52} height={14} />
        <Skeleton width={52} height={14} />
      </View>
    </View>
  );
}

/** A class in the agenda: the time on the left, name and details, a button. */
export function ClassRowSkeleton() {
  return (
    <View style={[styles.card, styles.row]}>
      <View style={{ gap: 6, alignItems: 'center' }}>
        <Skeleton width={44} height={16} />
        <Skeleton width={32} height={10} />
      </View>
      <View style={styles.lines}>
        <Skeleton width="62%" height={14} />
        <Skeleton width="40%" height={10} />
      </View>
      <Skeleton width={72} height={30} radius={15} />
    </View>
  );
}

/** A conversation: message bubbles on both sides. */
export function ChatSkeleton() {
  const bubbles: [boolean, DimensionValue, number][] = [
    [false, '62%', 38],
    [false, '44%', 38],
    [true, '55%', 38],
    [false, '70%', 56],
    [true, '38%', 38],
    [true, '60%', 56],
    [false, '48%', 38],
  ];
  return (
    <View style={{ gap: 10, paddingHorizontal: 16, paddingVertical: 12 }}>
      {bubbles.map(([mine, w, h], i) => (
        <View key={i} style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
          <Skeleton width={w} height={h} radius={18} />
        </View>
      ))}
    </View>
  );
}

/** A gym page header: cover, logo, name, a line of facts and a row of buttons. */
export function GymHeaderSkeleton() {
  return (
    <View style={{ gap: 12 }}>
      <Skeleton height={150} radius={0} />
      <View style={{ paddingHorizontal: 18, gap: 12, marginTop: -44 }}>
        <Skeleton width={84} height={84} radius={20} style={{ borderWidth: 3, borderColor: palette.background }} />
        <Skeleton width="60%" height={22} />
        <Skeleton width="42%" height={12} />
        <View style={styles.row}>
          <Skeleton width="31%" height={40} radius={12} />
          <Skeleton width="31%" height={40} radius={12} />
          <Skeleton width="31%" height={40} radius={12} />
        </View>
      </View>
    </View>
  );
}

/** Two columns of product cards (Mercado). */
export function ProductGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View style={styles.grid}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={styles.gridItem}>
          <Skeleton height={140} radius={12} />
          <Skeleton width="80%" height={12} />
          <Skeleton width="40%" height={14} />
        </View>
      ))}
    </View>
  );
}

/** A whole screen that hasn't loaded yet: the screen's background with its placeholders. */
export function ScreenSkeleton({
  children,
  padded = true,
  style,
}: {
  children: React.ReactNode;
  padded?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.screen, padded && styles.screenPad, style]}>{children}</View>;
}

/** A plain card of a given height (stats blocks, highlight cards, banners). */
export function CardSkeleton({ height, width, radius = 16 }: { height: number; width?: DimensionValue; radius?: number }) {
  return <Skeleton width={width} height={height} radius={radius} />;
}

const styles = makeStyles(() => ({
  block: { backgroundColor: palette.surfaceVariant, overflow: 'hidden' },
  shine: { position: 'absolute', top: 0, bottom: 0, left: 0, width: BAND },
  fill: { flex: 1 },
  card: { backgroundColor: palette.surface, borderRadius: 16, padding: 16, gap: 12 },
  feedPost: {
    gap: 12,
    paddingVertical: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: palette.surfaceVariant,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  lines: { flex: 1, gap: 7 },
  screen: { flex: 1, backgroundColor: palette.background, gap: 14 },
  screenPad: { padding: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  gridItem: { width: '47%', gap: 8 },
}));
