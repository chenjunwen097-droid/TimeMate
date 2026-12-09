/**
 * TimeMate 全局 UI 设计规范的主题数据源（P1）。
 * 来源：timemate_ui.md 第五节，逐字落地，未改色值。
 *
 * 与旧 `theme.ts` 的关系（过渡期双轨并行）：
 * - 新规范是唯一事实来源：`DARK_THEME` / `LIGHT_THEME`（`TimeMateTheme`）。
 * - 旧 `darkColors` / `lightColors` / `darkGradients` / `lightGradients`
 *   暂时保留，供 9 大页面在 P4 逐页迁移时对照，迁移完成后再清理。
 *   粗略对照：bg.base ~ colors.desk / gradients.backdrop，
 *   surface.l1/l2 ~ colors.glassSurface / glassWarmSurface，
 *   text.primary/accent/secondary ~ colors.ink / amberAccentText / inkSoft，
 *   accent.cta ~ gradients.amberCta，paper.* ~ colors.diaryPaper/diaryInk。
 * - `ThemeContext` 已暴露 `theme: TimeMateTheme`；页面应优先用它，
 *   不要再直接硬编码 ui.md 里的色值。
 */
export type ThemeMode = 'dark' | 'light';
export type GlassLevel = 1 | 2 | 3;
export type DollLightState =
  | 'home'
  | 'out'
  | 'presleep'
  | 'sleep'
  | 'miss'
  | 'lost'
  | 'idle'
  | 'dnd';

export interface TimeMateTheme {
  mode: ThemeMode;
  bg: {
    baseGradient: [string, string];
    orbs: { color: string; opacity: number }[];
    chatOrbOpacityScale: number;
  };
  surface: {
    l1: string;
    l2: string;
    l3Gradient: [string, string, string];
    nested: string;
    cornerGlow: string;
    tabBar: string;
    bubbleOther: string;
    bubbleSelf: string;
    matrixBoard: string;
    matrixLedOff: string;
  };
  lighting: {
    l1CornerOpacity: number;
    l2CornerOpacity: number;
    l3CornerOpacity: number;
  };
  border: {
    subtle: string;
    specular: [string, string, string];
    selected: string;
    bubbleSelf: string;
  };
  text: {
    primary: string;
    accent: string;
    secondary: string;
    muted: string;
    onCta: string;
    onTabActive: string;
  };
  accent: {
    cta: [string, string, string];
    ctaDisabledBg: string;
    ctaDisabledText: string;
    outlineBtnBg: string;
    outlineBtnBorder: string;
    outlineBtnText: string;
    tabActive: [string, string];
    sectionBar: [string, string];
    iconGlow: string;
  };
  semantic: {
    activeText: string;
    activeBg: string;
    activeBorder: string;
    sealCore: string;
    sealGlow: string;
    sealBg: string;
    dangerMutedBorder: string;
    dangerMutedText: string;
  };
  paper: {
    bg: string;
    ink: string;
    rule: string;
    border: string;
  };
  dollLights: Record<DollLightState, string>;
  shadow: {
    card: {
      shadowColor: string;
      shadowOpacity: number;
      shadowRadius: number;
      shadowOffset: { width: number; height: number };
      elevation: number;
    };
    ctaBloom: {
      shadowColor: string;
      shadowOpacity: number;
      shadowRadius: number;
      shadowOffset: { width: number; height: number };
      elevation: number;
    };
  };
}

export const DARK_THEME: TimeMateTheme = {
  mode: 'dark',
  bg: {
    baseGradient: ['#160F09', '#1D140C'],
    orbs: [
      { color: '#3D2A19', opacity: 0.72 },
      { color: '#2B1D12', opacity: 0.60 },
      { color: '#805B37', opacity: 0.40 },
    ],
    chatOrbOpacityScale: 0.35,
  },
  surface: {
    l1: 'rgba(38, 28, 19, 0.74)',
    l2: 'rgba(48, 35, 23, 0.80)',
    l3Gradient: ['rgba(69, 51, 35, 0.84)', 'rgba(40, 28, 19, 0.88)', 'rgba(94, 66, 39, 0.74)'],
    nested: 'rgba(22, 16, 11, 0.56)',
    cornerGlow: '#654721',
    tabBar: 'rgba(43, 31, 19, 0.78)',
    bubbleOther: 'rgba(44, 33, 24, 0.88)',
    bubbleSelf: 'rgba(92, 65, 38, 0.82)',
    matrixBoard: '#140E09',
    matrixLedOff: '#2E2620',
  },
  lighting: {
    l1CornerOpacity: 0,
    l2CornerOpacity: 0.18,
    l3CornerOpacity: 0.34,
  },
  border: {
    subtle: 'rgba(255, 218, 170, 0.14)',
    specular: [
      'rgba(224, 200, 176, 0.56)',
      'rgba(210, 175, 130, 0.20)',
      'rgba(255, 210, 150, 0.09)',
    ],
    selected: '#E8BC7D',
    bubbleSelf: 'rgba(232, 188, 125, 0.30)',
  },
  text: {
    primary: '#FFF9EE',
    accent: '#F3D39C',
    secondary: 'rgba(228, 212, 199, 0.74)',
    muted: 'rgba(196, 178, 158, 0.52)',
    onCta: '#3B1E08',
    onTabActive: '#FFFAE8',
  },
  accent: {
    cta: ['#F4C482', '#DFA45C', '#C5853E'],
    ctaDisabledBg: 'rgba(180, 132, 76, 0.36)',
    ctaDisabledText: 'rgba(59, 30, 8, 0.55)',
    outlineBtnBg: 'rgba(38, 28, 19, 0.75)',
    outlineBtnBorder: '#D9A76A',
    outlineBtnText: '#F5D6A8',
    tabActive: ['#DDB579', '#DBB071'],
    sectionBar: ['#E8BC7D', '#B28C5B'],
    iconGlow: '#FFAE52',
  },
  semantic: {
    activeText: '#72C8A0',
    activeBg: 'rgba(64, 132, 102, 0.22)',
    activeBorder: 'rgba(114, 200, 160, 0.35)',
    sealCore: '#B85A4A',
    sealGlow: '#E8927E',
    sealBg: 'rgba(184, 90, 74, 0.24)',
    dangerMutedBorder: 'rgba(224, 148, 128, 0.26)',
    dangerMutedText: '#F0D5C8',
  },
  paper: {
    bg: '#F2ECE4',
    ink: '#2E241C',
    rule: 'rgba(180, 120, 105, 0.35)',
    border: 'rgba(255, 245, 232, 0.25)',
  },
  dollLights: {
    home: '#F6CA86',
    out: '#B8B2AA',
    presleep: '#D89648',
    sleep: '#6E85A8',
    miss: '#F7C678',
    lost: '#6A7A94',
    idle: '#6DB39A',
    dnd: '#B8788E',
  },
  shadow: {
    card: {
      shadowColor: '#000000',
      shadowOpacity: 0.34,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 10 },
      elevation: 6,
    },
    ctaBloom: {
      shadowColor: '#F4C482',
      shadowOpacity: 0.30,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 6,
    },
  },
};

export const LIGHT_THEME: TimeMateTheme = {
  mode: 'light',
  bg: {
    baseGradient: ['#FEEFDC', '#FBF0E6'],
    orbs: [
      { color: '#FBDBB5', opacity: 0.85 },
      { color: '#FCECDC', opacity: 0.72 },
      { color: '#F3D2B0', opacity: 0.80 },
    ],
    chatOrbOpacityScale: 0.50,
  },
  surface: {
    l1: 'rgba(255, 249, 242, 0.76)',
    l2: 'rgba(255, 246, 236, 0.82)',
    l3Gradient: ['rgba(253, 243, 231, 0.88)', 'rgba(249, 233, 217, 0.80)', 'rgba(251, 227, 200, 0.84)'],
    nested: 'rgba(242, 224, 202, 0.42)',
    cornerGlow: '#FDE6CA',
    tabBar: 'rgba(249, 236, 219, 0.84)',
    bubbleOther: 'rgba(255, 250, 244, 0.92)',
    bubbleSelf: '#F8DFC0',
    matrixBoard: '#2A2018',
    matrixLedOff: '#44372C',
  },
  lighting: {
    l1CornerOpacity: 0,
    l2CornerOpacity: 0.42,
    l3CornerOpacity: 0.68,
  },
  border: {
    subtle: 'rgba(215, 180, 140, 0.28)',
    specular: [
      'rgba(255, 255, 253, 0.96)',
      'rgba(255, 245, 232, 0.55)',
      'rgba(235, 205, 175, 0.30)',
    ],
    selected: '#D99B52',
    bubbleSelf: 'rgba(220, 165, 95, 0.35)',
  },
  text: {
    primary: '#260F00',
    accent: '#B8742A',
    secondary: '#6E5E4E',
    muted: 'rgba(110, 94, 78, 0.58)',
    onCta: '#451500',
    onTabActive: '#331D06',
  },
  accent: {
    cta: ['#F9D4A7', '#F7C894', '#F1B46F'],
    ctaDisabledBg: 'rgba(224, 184, 136, 0.45)',
    ctaDisabledText: 'rgba(69, 21, 0, 0.42)',
    outlineBtnBg: 'rgba(255, 248, 240, 0.88)',
    outlineBtnBorder: '#D99B52',
    outlineBtnText: '#8C5319',
    tabActive: ['#F9D18E', '#FADCA9'],
    sectionBar: ['#F3DDC0', '#E0B781'],
    iconGlow: '#FFCA80',
  },
  semantic: {
    activeText: '#2D8A62',
    activeBg: 'rgba(45, 138, 98, 0.12)',
    activeBorder: 'rgba(45, 138, 98, 0.28)',
    sealCore: '#C95D4B',
    sealGlow: '#F2A899',
    sealBg: 'rgba(201, 93, 75, 0.14)',
    dangerMutedBorder: 'rgba(190, 100, 85, 0.28)',
    dangerMutedText: '#8F3D30',
  },
  paper: {
    bg: '#FFFDF9',
    ink: '#2A1E15',
    rule: 'rgba(210, 145, 125, 0.42)',
    border: 'rgba(220, 195, 170, 0.40)',
  },
  dollLights: {
    home: '#DF9A3E',
    out: '#8F8880',
    presleep: '#C77B28',
    sleep: '#4E6B96',
    miss: '#E39836',
    lost: '#526482',
    idle: '#3D9174',
    dnd: '#9E5A72',
  },
  shadow: {
    card: {
      shadowColor: '#B88450',
      shadowOpacity: 0.12,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 8 },
      elevation: 3,
    },
    ctaBloom: {
      shadowColor: '#E8A558',
      shadowOpacity: 0.26,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 5 },
      elevation: 4,
    },
  },
};
