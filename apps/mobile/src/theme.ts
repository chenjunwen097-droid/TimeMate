import { Platform } from 'react-native';

/**
 * 「深夜暖灯书房 / Warm Lamp Study」全局色彩与材质系统。
 * 保留部分旧语义键名映射（lavender/peach/mint 等）以便平滑衔接，视觉统一为深夜暖木桌面与器物材质。
 */
export const colors = {
  // Core study desk & surfaces
  desk: '#161412',
  surface: '#211D1A',
  surfaceRaised: '#2B2521',
  paper: '#1E1A17',
  white: '#FFFFFF',

  // Typography
  ink: '#F2EBE1',
  inkSoft: '#A4998D',

  // Warm lamp accents (kept compatible with existing key names)
  amber: '#DDA15E',
  amberBright: '#E9B97F',
  amberOn: '#1A1511',
  amberSoft: 'rgba(221, 161, 94, 0.15)',

  lavender: '#DDA15E',
  lavenderDark: '#E9B97F',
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

  // Lines & frosted glass surfaces
  line: 'rgba(242, 235, 225, 0.10)',
  warmBorder: 'rgba(242, 235, 225, 0.15)',
  glassSurface: 'rgba(38, 32, 27, 0.72)',
  glassSurfaceStrong: 'rgba(28, 23, 19, 0.86)',
  glassWarmSurface: 'rgba(64, 48, 34, 0.68)',
  glassBubbleMine: 'rgba(221, 161, 94, 0.22)',
  glassBubblePartner: 'rgba(42, 35, 30, 0.74)',
  glassBorder: 'rgba(255, 243, 226, 0.12)',
  glassHighlight: 'rgba(255, 246, 232, 0.22)',
  glassBackdrop: 'rgba(10, 8, 7, 0.68)',
  mutedFill: 'rgba(35, 30, 26, 0.90)',
  danger: '#E07A7A',
} as const;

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
