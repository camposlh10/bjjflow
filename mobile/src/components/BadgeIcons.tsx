import Svg, { Circle, Polygon, Rect } from 'react-native-svg';

import { palette } from '../theme/theme';

/*
 * The app's identity badges, drawn from the logo's chevrons (see BrandMark):
 * a person is round, a gym is square, Pro is a gold hexagon. They sit next to a
 * name, like the verified tick, so you can tell who posted at a glance.
 */

type BadgeProps = { size?: number };

/** An athlete (a person's account): a round badge, head over chevron shoulders. */
export function AthleteIcon({ size = 15 }: BadgeProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Atleta">
      <Circle cx={12} cy={12} r={12} fill={palette.outline} />
      <Circle cx={12} cy={8.4} r={3.1} fill={palette.textPrimary} />
      <Polygon points="5.6,19 12,12.8 18.4,19 15.3,19 12,15.8 8.7,19" fill={palette.primary} />
    </Svg>
  );
}

/** A gym: a crimson square, a roof over the face-off mark (the mat). */
export function GymIcon({ size = 15 }: BadgeProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Academia">
      <Rect width={24} height={24} rx={6} fill={palette.primary} />
      <Polygon points="5,10 12,4 19,10 16.4,10 12,6.6 7.6,10" fill={palette.onPrimary} />
      <Polygon points="7,11.5 9.1,11.5 11.47,15.18 9.1,18.87 7,18.87 9.37,15.18" fill={palette.onPrimary} />
      <Polygon points="17,11.5 14.9,11.5 12.53,15.18 14.9,18.87 17,18.87 14.63,15.18" fill={palette.onPrimary} />
    </Svg>
  );
}

/** A Pro member: a gold hexagon with two rank-up chevrons. */
export function ProIcon({ size = 15 }: BadgeProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityLabel="Pro">
      <Polygon
        points="12,1 21.5,6.5 21.5,17.5 12,23 2.5,17.5 2.5,6.5"
        fill={palette.pro}
        stroke={palette.pro}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <Polygon points="7,11 12,6.3 17,11 17,13.6 12,9 7,13.6" fill="#1A1205" />
      <Polygon points="7,16 12,11.3 17,16 17,18.6 12,14 7,18.6" fill="#1A1205" />
    </Svg>
  );
}

/** The badge for a person: Pro if they are, otherwise the athlete one. */
export function PersonBadge({ pro, size }: { pro?: boolean; size?: number }) {
  return pro ? <ProIcon size={size} /> : <AthleteIcon size={size} />;
}
