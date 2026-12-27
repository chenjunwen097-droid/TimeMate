import { Platform, type ImageStyle, type ViewStyle } from 'react-native';

const amber = { filter: 'brightness(1.035) saturate(1.14)' };
const glow = { filter: `${amber.filter} drop-shadow(0px 0px 3px #FFA93852)` };
// React Native Web applies the filter to both the image and its container.
const webGlow = { filter: `${amber.filter} drop-shadow(0px 0px 3px #FFA93829)` };

// Stable React Native on iOS does not enable SwiftUI filters. Use the
// existing SVG Core Image path to lift RGB while keeping the alpha channel.
export const iosPortraitFilters: import('react-native-svg/filter-image').Filters = [
  { name: 'feColorMatrix', type: 'matrix', values: [
    1.035, 0, 0, 0, 0,
    0, 1.035, 0, 0, 0,
    0, 0, 1.035, 0, 0,
    0, 0, 0, 1, 0,
  ] },
  { name: 'feColorMatrix', type: 'saturate', values: [1.14] },
];

export function amberPortrait(): ImageStyle & Pick<ViewStyle, 'filter'> {
  if (Platform.OS === 'web') return webGlow;
  // On Android before API 31, adding a drop shadow disables the whole filter chain.
  return Platform.OS === 'android' && Platform.Version < 31 ? amber : glow;
}
