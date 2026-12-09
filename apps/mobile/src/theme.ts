import { Platform } from 'react-native';

export type ThemeMode = 'dark' | 'light';

/**
 * TimeMate 2.3「凝态玻璃双模式（深夜暖灯 / 晨光暖白）× 暖琥珀微光」色彩与材质系统。
 * 保留旧语义键名（lavender/peach/mint 等）以便平滑衔接；默认导出 `colors = darkColors` 兼容既有页面。
 */
export const darkColors = {
  // Core study desk & surfaces
  desk: '#1B140F',
  surface: '#2B2018',
  surfaceRaised: '#35261B',
  paper: '#241A13',
  white: '#FFFFFF',

  // Typography
  ink: '#F7EBDD',
  inkSoft: '#B9A48D',

  // Living Amber Glow accents
  amber: '#E7AE64',
  amberBright: '#FFD28D',
  amberDeep: '#C7853C',
  amberAccentText: '#F0C488',
  amberOn: '#1A140F',
  amberSoft: 'rgba(231, 174, 100, 0.16)',
  amberGlow: 'rgba(217, 148, 76, 0.34)',

  lavender: '#DDA15E',
  lavenderDark: '#F0C488',
  lavenderPale: 'rgba(221, 161, 94, 0.14)',

  sky: '#7C93B0',
  peach: '#D99478',
  peachPale: 'rgba(217, 148, 120, 0.15)',
  mint: '#6CA38E',
  mintDark: '#86BEA9',
  rose: '#C9828D',

  // Real physical stationery & Polaroid materials
  diaryPaper: '#F4ECE0',
  diaryPaperEdge: '#E5D9C7',
  diaryInk: '#2B231D',
  diaryInkSoft: '#6E6053',
  diaryRule: 'rgba(130, 108, 86, 0.16)',

  // Lines & Liquid Glass surfaces (Dark Warm Lamp)
  line: 'rgba(247, 235, 221, 0.10)',
  warmBorder: 'rgba(226, 178, 119, 0.22)',
  glassSurface: 'rgba(54, 39, 28, 0.62)',
  glassSurfaceStrong: 'rgba(28, 21, 16, 0.88)',
  glassWarmSurface: 'rgba(65, 46, 31, 0.68)',
  glassBubbleMine: 'rgba(231, 174, 100, 0.22)',
  glassBubblePartner: 'rgba(43, 32, 24, 0.76)',
  glassBorder: 'rgba(226, 178, 119, 0.20)',
  glassHighlight: 'rgba(255, 238, 212, 0.30)',
  glassBackdrop: 'rgba(10, 8, 7, 0.68)',
  mutedFill: 'rgba(36, 26, 19, 0.90)',
  danger: '#E07A7A',
} as const;

export const lightColors: { [K in keyof typeof darkColors]: string } = {
  // Core sunlit ivory desk & surfaces
  desk: '#FBF7F0',
  surface: '#FFFCF7',
  surfaceRaised: '#F8F0E5',
  paper: '#FFFCF7',
  white: '#FFFFFF',

  // Typography (high-contrast warm espresso)
  ink: '#493426',
  inkSoft: '#8A7360',

  // Living Amber Glow accents (shared across both modes)
  amber: '#D99A4E',
  amberBright: '#F5CC8B',
  amberDeep: '#B97935',
  amberAccentText: '#B5722E',
  amberOn: '#1E150E',
  amberSoft: 'rgba(217, 154, 78, 0.16)',
  amberGlow: 'rgba(245, 214, 168, 0.38)',

  lavender: '#DDA15E',
  lavenderDark: '#B5722E',
  lavenderPale: 'rgba(221, 161, 94, 0.14)',

  sky: '#7C93B0',
  peach: '#D99478',
  peachPale: 'rgba(217, 148, 120, 0.16)',
  mint: '#6CA38E',
  mintDark: '#4D826D',
  rose: '#C9828D',

  // Stationery
  diaryPaper: '#FFFBF3',
  diaryPaperEdge: '#E8D9C3',
  diaryInk: '#2A2018',
  diaryInkSoft: '#6E6053',
  diaryRule: 'rgba(130, 108, 86, 0.14)',

  // Lines & Liquid Glass surfaces (Light Morning Ivory)
  line: 'rgba(152, 129, 109, 0.16)',
  warmBorder: 'rgba(237, 224, 206, 0.92)',
  glassSurface: 'rgba(255, 253, 249, 0.72)',
  glassSurfaceStrong: 'rgba(255, 252, 247, 0.92)',
  glassWarmSurface: 'rgba(255, 248, 238, 0.80)',
  glassBubbleMine: 'rgba(217, 154, 78, 0.20)',
  glassBubblePartner: 'rgba(255, 253, 249, 0.88)',
  glassBorder: 'rgba(237, 224, 206, 0.85)',
  glassHighlight: 'rgba(255, 255, 255, 0.92)',
  glassBackdrop: 'rgba(73, 52, 38, 0.36)',
  mutedFill: 'rgba(248, 240, 229, 0.90)',
  danger: '#D45D5D',
};

export type ThemeColors = { [K in keyof typeof darkColors]: string };

export interface ThemeGradients {
  backdrop: readonly [string, string, string];
  heroGlass: readonly [string, string];
  statusGlass: readonly [string, string];
  cardGlass: readonly [string, string];
  tabBarGlass: readonly [string, string];
  amberCta: readonly [string, string, string];
  tabPill: readonly [string, string, string];
}

export const darkGradients: ThemeGradients = {
  backdrop: ['#1B140F', '#221811', '#382415'],
  heroGlass: ['rgba(65, 46, 31, 0.64)', 'rgba(38, 27, 19, 0.56)'],
  statusGlass: ['rgba(52, 37, 26, 0.58)', 'rgba(36, 26, 19, 0.52)'],
  cardGlass: ['rgba(58, 42, 30, 0.62)', 'rgba(40, 29, 21, 0.54)'],
  tabBarGlass: ['rgba(56, 41, 30, 0.74)', 'rgba(38, 27, 20, 0.78)'],
  amberCta: ['#FFD28D', '#E7AE64', '#C7853C'],
  tabPill: ['#FFD28D', '#E7AE64', '#C7853C'],
};

export const lightGradients: ThemeGradients = {
  backdrop: ['#FBF7F0', '#F7EFE4', '#F1DEC6'],
  heroGlass: ['rgba(255, 251, 246, 0.64)', 'rgba(252, 236, 224, 0.54)'],
  statusGlass: ['rgba(255, 250, 244, 0.62)', 'rgba(251, 235, 224, 0.54)'],
  cardGlass: ['rgba(255, 251, 246, 0.64)', 'rgba(251, 234, 222, 0.56)'],
  tabBarGlass: ['rgba(255, 252, 247, 0.74)', 'rgba(251, 239, 227, 0.68)'],
  amberCta: ['#F5CC8B', '#E3A456', '#C68239'],
  tabPill: ['#F7D08E', '#EAA658', '#DF9646'],
};

export function getThemeTokens(mode: ThemeMode): {
  colors: ThemeColors;
  gradients: ThemeGradients;
} {
  return mode === 'light'
    ? { colors: lightColors, gradients: lightGradients }
    : { colors: darkColors, gradients: darkGradients };
}

/** Backwards-compatible static alias (Dark Warm Lamp). */
export const colors = darkColors;

export const fonts = {
  body: Platform.select({
    ios: 'Avenir Next',
    android: 'sans-serif',
    web: '"Avenir Next", "Noto Sans SC", "Microsoft YaHei", sans-serif',
  }),
  display: Platform.select({
    ios: 'Avenir Next',
    android: 'sans-serif',
    web: '"Avenir Next", "Noto Sans SC", "Microsoft YaHei", sans-serif',
  }),
  handwriting: 'DiaryPen',
} as const;

export const typeScale = {
  display: { fontSize: 30, lineHeight: 38, fontWeight: '700' as const },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700' as const },
  subtitle: { fontSize: 16, lineHeight: 24, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 23, fontWeight: '400' as const },
  small: { fontSize: 12, lineHeight: 18, fontWeight: '500' as const },
};

export const spacing = {
  x1: 4,
  x2: 8,
  x3: 12,
  x4: 16,
  x5: 20,
  x6: 24,
  x7: 32,
  x8: 40,
};

export const radius = {
  small: 10,
  medium: 14,
  large: 20,
  pill: 999,
};

export const shadow = Platform.select({
  web: { boxShadow: '0 20px 54px rgba(0, 0, 0, 0.45)' },
  default: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.34,
    shadowRadius: 22,
    elevation: 8,
  },
});
