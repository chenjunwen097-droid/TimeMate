import { Platform } from 'react-native';

export const colors = {
  ink: '#26243A',
  inkSoft: '#66637E',
  paper: '#FBFAFF',
  white: '#FFFFFF',
  lavender: '#6F74D8',
  lavenderDark: '#5056BC',
  lavenderPale: '#ECEEFF',
  sky: '#C8D7FF',
  peach: '#FFD1BF',
  peachPale: '#FFF0E8',
  mint: '#CBEBDD',
  mintDark: '#3B7967',
  rose: '#F4C7D8',
  line: 'rgba(75, 69, 122, 0.10)',
  mutedFill: 'rgba(255,255,255,0.68)',
  danger: '#A34255',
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
  small: 12,
  medium: 18,
  large: 26,
  pill: 999,
};

export const shadow = Platform.select({
  web: { boxShadow: '0 18px 55px rgba(61, 55, 111, 0.16)' },
  default: {
    shadowColor: '#413A78',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.13,
    shadowRadius: 24,
    elevation: 6,
  },
});
