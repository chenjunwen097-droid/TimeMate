export type ThemeMode = 'dark' | 'light';

export type DollLightState =
  | 'home'
  | 'out'
  | 'presleep'
  | 'sleep'
  | 'miss'
  | 'lost'
  | 'idle'
  | 'dnd';

/**
 * 状态光定义色单一事实源（AUDIT-17 #77，旧版 coreColors 口径）：
 * 爱心资产中下部边缘采样色，深浅模式同值。光点核心（core）与
 * 芯层（glow）以此为基准：深色直接用定义色；浅色清晰度增强——
 * 核心 = 定义色向芯层深色混 35%，芯层 = 同色相加深增饱和。
 * 守夜黑芯、失联灰语义保留。
 */
export const DOLL_LIGHT_COLORS: Record<DollLightState, string> = {
  home: '#FFC28A',
  out: '#86E4BE',
  presleep: '#9AC0F1',
  sleep: '#FFC28A',
  miss: '#FFADC1',
  lost: '#BFBFBF',
  idle: '#FFC28A',
  dnd: '#000000',
};

export const DOLL_CORE_COLORS: Record<ThemeMode, Record<DollLightState, string>> = {
  dark: { ...DOLL_LIGHT_COLORS },
  light: {
    home: '#FAAC65',
    out: '#5FCEA0',
    presleep: '#7AA8E8',
    sleep: '#FAAC65',
    miss: '#FD8CA9',
    lost: '#9D9D9D',
    idle: '#FAAC65',
    dnd: '#000000',
  },
};

export const DOLL_GLOW_COLORS: Record<ThemeMode, Record<DollLightState, string>> = {
  dark: { ...DOLL_LIGHT_COLORS },
  light: {
    home: '#F0831F',
    out: '#17A668',
    presleep: '#3E7CD6',
    sleep: '#F0831F',
    miss: '#F94F7C',
    lost: '#5F5F5F',
    idle: '#F0831F',
    dnd: '#000000',
  },
};

/** 按主题取光点双色：核心与芯层均以状态光定义色（边缘色）为基准。 */
export function dollDotColors(
  isDark: boolean,
  state: DollLightState,
): { coreColor: string; glowColor: string } {
  const mode: ThemeMode = isDark ? 'dark' : 'light';
  return {
    coreColor: DOLL_CORE_COLORS[mode][state],
    glowColor: DOLL_GLOW_COLORS[mode][state],
  };
}

/** Global synchronized breathing clock parameters for all glow dots & hero heart. */
export const BREATHING_CLOCK = {
  periodMs: 4000,
  minOpacity: 0.15,
  gamma: 2.2,
} as const;

/** Pearl Glow colors for semantic UI and low-blur solid fallbacks. */
export const PEARL_GLOW_TOKENS = {
  textMuted: '#786355',
  border: '#E7D7C9',
  blurFallback: '#FFFAF4',
  blushFallback: '#FCECE7',
  emotionBlueFallback: '#E3EFF8',
  tabHoney: ['#FFE5B3', '#FFC978'] as const,
  homeGlass: {
    hero: [
      'rgba(251,242,233,0.79)',
      'rgba(255,242,226,0.64)',
      'rgba(255,215,206,0.80)',
      'rgba(250,208,204,0.88)',
    ] as const,
    notice: ['rgba(255,250,242,0.68)', 'rgba(248,236,224,0.54)', 'rgba(255,249,242,0.74)'] as const,
    doll: ['rgba(255,245,235,0.76)', 'rgba(254,226,218,0.72)'] as const,
    capsule: ['rgba(255,241,218,0.76)', 'rgba(255,229,193,0.76)'] as const,
    nav: ['rgba(252,233,225,0.82)', 'rgba(255,245,234,0.86)', 'rgba(248,237,229,0.85)'] as const,
    emotion: {
      joy: ['rgba(251,228,172,0.84)', 'rgba(251,228,172,0.76)'] as const,
      excited: ['rgba(251,227,200,0.84)', 'rgba(251,227,200,0.76)'] as const,
      missing: ['rgba(242,216,209,0.84)', 'rgba(242,216,209,0.76)'] as const,
      calm: ['rgba(227,238,227,0.84)', 'rgba(227,238,227,0.76)'] as const,
      expecting: ['rgba(245,228,187,0.84)', 'rgba(245,228,187,0.76)'] as const,
      cozy: ['rgba(251,227,200,0.84)', 'rgba(251,227,200,0.76)'] as const,
      tired: ['rgba(232,229,225,0.84)', 'rgba(232,229,225,0.76)'] as const,
      sad: ['rgba(216,234,248,0.84)', 'rgba(216,234,248,0.76)'] as const,
      heartbroken: ['rgba(216,234,248,0.84)', 'rgba(216,234,248,0.76)'] as const,
      anxious: ['rgba(245,228,187,0.84)', 'rgba(245,228,187,0.76)'] as const,
      angry: ['rgba(243,218,212,0.84)', 'rgba(243,218,212,0.76)'] as const,
      confused: ['rgba(227,239,248,0.84)', 'rgba(227,239,248,0.76)'] as const,
    },
  },
  glassRefraction: {
    top: ['rgba(255,255,255,0.28)', 'rgba(255,255,255,0.10)', 'rgba(255,255,255,0)'] as const,
    left: ['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.02)'] as const,
    bottom: ['rgba(255,255,255,0)', 'rgba(255,255,255,0.12)'] as const,
  },
  mood: {
    happy: { bg: '#FBE4AC', fg: '#805117' },
    miss: { bg: '#F2D8D1', fg: '#8A4D45' },
    calm: { bg: '#E3EEE3', fg: '#496D54' },
    sad: { bg: '#D8EAF8', fg: '#3F6484' },
    worry: { bg: '#F5E4BB', fg: '#845219' },
    tired: { bg: '#E8E5E1', fg: '#645B53' },
  },
} as const;

export const THEME_TOKENS = {
  dark: {
    bgGradient: ['#14100D', '#1B140F', '#231811'] as const,
    orbs: ['#C48644', '#A86C34', '#D4924A'] as const,
    textPrimary: '#FFF7EC',
    textAccent: '#F3D39C',
    textSecondary: 'rgba(242,226,206,0.62)',
    ctaGradient: ['#EDC182', '#DC9F57', '#D19146'] as const,
    surfaceL1Bg: 'rgba(38,28,19,0.74)',
    surfaceL2GlowAlpha: 0.18,
    surfaceL3GlowAlpha: 0.34,
    l1Border: 'rgba(255,218,170,0.14)',
    l2Bg: 'rgba(48,35,23,0.80)',
    l2BorderGradient: ['rgba(240, 216, 184, 0.65)', 'rgba(210, 175, 130, 0.18)', 'rgba(255, 210, 150, 0.08)'] as const,
    l3Gradient: ['rgba(69,51,35,0.84)', 'rgba(40,28,19,0.88)', 'rgba(94,66,39,0.74)'] as const,
    l3BorderGradient: ['rgba(240, 216, 184, 0.65)', 'rgba(210, 175, 130, 0.18)', 'rgba(255, 210, 150, 0.08)'] as const,
    overlayOpaqueBg: '#1C1510',
    tabBarActiveBg: 'rgba(240,200,140,0.20)',
    ctaBloomColor: 'rgba(218,152,74,0.40)',
    shadowColor: '#000000',
    glowWarmColor: '#F4C482',
    bgVignette: ['rgba(10,6,3,0)', 'rgba(10,6,3,0.22)'] as const,
    orbOpacity: [0.16, 0.12, 0.14] as const,
    cardRimHighlight: 'rgba(255,236,209,0)',
    cardInnerShade: ['rgba(10,6,3,0)', 'rgba(10,6,3,0)'] as const,
    cardAmbientGlowAlpha: 0,
    ctaHighlight: 'rgba(255,248,232,0.65)',
    tabBarActiveGradient: ['#F0C88C', '#D99E56'] as const,
    mamaiBtnBg: 'rgba(56,42,30,0.84)',
    ctaText: '#2B1A08',
    danger: '#F28B82',
    dangerBg: '#3A1F1C',
    dangerBorder: 'rgba(242,139,130,0.55)',
  },
  light: {
    bgGradient: ['#FCF5F0', '#FFFCF6', '#F7E1DA'] as const,
    orbs: ['rgba(254,248,223,0.70)', 'rgba(242,216,209,0.42)', 'rgba(242,216,209,0)'] as const,
    textPrimary: '#342219',
    textAccent: '#99510B',
    textSecondary: '#725B4D',
    ctaGradient: ['#FFE8B1', '#F8CA75', '#FFC968'] as const,
    surfaceL1Bg: 'rgba(255,252,246,0.92)',
    surfaceL2GlowAlpha: 0,
    surfaceL3GlowAlpha: 0,
    l1Border: 'rgba(231,215,201,0.55)',
    l2Bg: 'rgba(255,252,246,0.66)',
    l2BorderGradient: ['rgba(255,255,255,0.85)', 'rgba(231,215,201,0.42)', 'rgba(231,215,201,0.42)'] as const,
    l3Gradient: ['rgba(255,252,246,0.82)', 'rgba(255,252,246,0.76)', 'rgba(242,216,209,0.20)'] as const,
    l3BorderGradient: ['rgba(255,255,255,0.85)', 'rgba(231,215,201,0.42)', 'rgba(231,215,201,0.42)'] as const,
    overlayOpaqueBg: '#FFFCF6',
    tabBarActiveBg: 'rgba(248,202,117,0.28)',
    ctaBloomColor: 'rgba(210,154,69,0.18)',
    shadowColor: '#A77A63',
    glowWarmColor: '#FEF8DF',
    bgVignette: ['rgba(255,255,255,0)', 'rgba(255,255,255,0)'] as const,
    orbOpacity: [1, 1, 0] as const,
    cardRimHighlight: 'rgba(255,255,255,0.85)',
    cardInnerShade: ['rgba(255,255,255,0)', 'rgba(255,255,255,0.18)'] as const,
    cardAmbientGlowAlpha: 0,
    ctaHighlight: 'rgba(255,255,255,0.85)',
    tabBarActiveGradient: ['rgba(255,212,190,0.95)', 'rgba(255,194,147,0.88)'] as const,
    mamaiBtnBg: '#FBE3C8',
    ctaText: '#342219',
    danger: '#9C4D43',
    dangerBg: '#FCEAE6',
    dangerBorder: 'rgba(156,77,67,0.36)',
  },
} as const;

export type ThemeTokens = (typeof THEME_TOKENS)[ThemeMode];
