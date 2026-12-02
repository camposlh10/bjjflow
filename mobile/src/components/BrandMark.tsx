import Svg, { Polygon } from 'react-native-svg';

import { palette } from '../theme/theme';

/** The Face-off mark (two chevrons facing each other), same shapes as assets/brand/mark.svg. */
export default function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <Svg width={(size * 76) / 56} height={size} viewBox="12 22 76 56">
      <Polygon points="12,22 28,22 46,50 28,78 12,78 30,50" fill={palette.textPrimary} />
      <Polygon points="88,22 72,22 54,50 72,78 88,78 70,50" fill={palette.primary} />
    </Svg>
  );
}
