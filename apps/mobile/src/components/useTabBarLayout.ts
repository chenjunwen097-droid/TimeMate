import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ThemeMode } from '../theme';

/** The last scrollable action must clear the whole floating bar and the system inset. */
export function useTabBarLayout(mode: ThemeMode) {
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const dark = mode === 'dark';
  const barHeight = (dark ? 72 : 66) + Math.max(0, fontScale - 1) * 16;
  const bottom = Math.max(insets.bottom, 0) + (dark ? 10 : 8);
  const reserved = bottom + barHeight;
  return { barHeight, bottom, reserved, scrollPadding: Math.max(112, reserved + 16) };
}
