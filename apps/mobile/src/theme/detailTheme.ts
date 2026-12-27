import { pearl } from './pearl';
import { PEARL_GLOW_TOKENS, THEME_TOKENS, type ThemeMode } from './tokens';
import { warmGlass } from './warmGlass';

const dark = THEME_TOKENS.dark;
const inset = 'rgba(48,29,25,0.70)';
const light = {
  ...pearl,
  tabHoney: PEARL_GLOW_TOKENS.tabHoney,
  coupleArt: require('../../assets/home/hero-scene-light.png'),
} as const;

// Detail screens share the same layout, type sizes and touch targets in both themes.
const warm = {
  blush: warmGlass.rose,
  warm: warmGlass.honey,
  reading: warmGlass.reading,
  tabHoney: dark.tabBarActiveGradient,
  coupleArt: require('../../assets/home/hero-scene-dark.png'),
  scrim: { backgroundColor: 'rgba(22,13,12,0.68)' },
  paper: { backgroundColor: warmGlass.color.reading, borderColor: dark.l1Border },
  paperShadow: { ...pearl.paperShadow, shadowColor: dark.shadowColor, shadowOpacity: 0.3 },
  photo: { ...pearl.photo, borderColor: dark.l1Border },
  halo: { ...pearl.halo, backgroundColor: inset, borderColor: dark.l1Border },
  signature: { ...pearl.signature, borderTopColor: dark.l1Border },
  back: { ...pearl.back, backgroundColor: dark.surfaceL1Bg, borderColor: dark.l1Border },
  field: { ...pearl.field, backgroundColor: inset, borderColor: dark.l1Border, color: dark.textPrimary },
  pageTitle: { ...pearl.pageTitle, color: dark.textPrimary },
  sectionTitle: { ...pearl.sectionTitle, color: dark.textPrimary },
  description: { ...pearl.description, color: dark.textSecondary },
} as const;

export function detailTheme(mode: ThemeMode) {
  return mode === 'light' ? light : warm;
}
