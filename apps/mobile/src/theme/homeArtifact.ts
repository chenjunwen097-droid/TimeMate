import type { EmotionKey } from '../assets/placeholderSpec';
import type { DeviceContextValue } from '../providers/DeviceProvider';
import { BREATHING_CLOCK, PEARL_GLOW_TOKENS, type ThemeMode } from './tokens';

const { mood } = PEARL_GLOW_TOKENS;
const homeMoods = {
  joy: mood.happy,
  excited: mood.happy,
  missing: mood.miss,
  calm: mood.calm,
  expecting: mood.worry,
  cozy: mood.happy,
  tired: mood.tired,
  sad: mood.sad,
  heartbroken: mood.sad,
  anxious: mood.worry,
  angry: mood.miss,
  confused: mood.sad,
} satisfies Record<EmotionKey, { bg: string; fg: string }>;

export function getHomeMood(emotion: EmotionKey) {
  return homeMoods[emotion];
}

/** 360 dp 仍能并排展示说明和插图。各高度不含两侧各 1 dp 的玻璃边。 */
export function getPearlHomeLayout(width: number, fontScale: number, availableHeight: number) {
  const narrow = width < 380;
  // 标准布局为 702 dp，底部再为导航留出 16 dp。更矮时保留滚动。
  const compact = availableHeight < 718;
  return {
    top: compact ? 12 : 20,
    sectionGap: compact ? 12 : 20,
    headingGap: compact ? 8 : 10,
    heroHeight: compact ? 150 : 156,
    noticeHeight: compact ? 66 : 70,
    quickHeight: compact ? 106 : 112,
    heroPadding: narrow ? 16 : 18,
    heroGap: narrow ? 4 : 6,
    heroArtWidth: width < 360 ? 90 : narrow ? 110 : 126,
    stackHero: width < 320 || fontScale > (width < 360 ? 1.05 : 1.15),
    // Each half card reserves 95 dp for the rim, padding and illustration.
    stacked: width < 360 || (width - 32 - 12) / 2 < 95 + 4 * 14.5 * fontScale || fontScale > 1.15,
  };
}

export function getHomeLampBadge(
  mode: ThemeMode,
  { binding, deviceStatus, connectionStatus }: Pick<
    DeviceContextValue, 'binding' | 'deviceStatus' | 'connectionStatus'
  >,
) {
  // 访客的实时通道也会重连，不能据此推断有实体灯。
  if (!binding && mode === 'light') return '虚拟灯语';
  if (binding && deviceStatus === 'online' && connectionStatus === 'connected') return '已连接';
  if (connectionStatus === 'connecting' || connectionStatus === 'reconnecting') return '连接中';
  return binding ? '未连接' : '未绑定';
}

/**
 * 首页「现在就做」双卡（玩偶灯语小熊 / 情感胶囊）资产视觉参数 (#71 补充)。
 *
 * 浅色仅使用静态柔光和接触阴影。深色的底层光晕以 staggerMs 错峰呼吸，
 * 周期与全局时钟一致 (4s、下限 0.15、u^2.2)，不表示硬件状态。
 */
export const HOME_ARTIFACT = {
  iconSize: 72,
  // 浅色小熊完整素材主体只占画布约六成（胶囊约四分之三），同为 72dp 时
  // 视觉分量明显偏小；仅浅色小熊放大到 84dp，不重裁素材、其余资产不变。
  lightBearIconSize: 84,
  backdropSize: 80,
  breathPeriodMs: BREATHING_CLOCK.periodMs,
  breathMinRatio: BREATHING_CLOCK.minOpacity,
  staggerMs: 650,
} as const;

export interface HomeArtifactVisual {
  haloSize: number;
  haloPeakOpacity: number;
  backdropColor: string | null;
  backdropBorderColor: string | null;
}

export function getHomeArtifactVisual(mode: ThemeMode): HomeArtifactVisual {
  if (mode === 'light') {
    return {
      haloSize: 120,
      haloPeakOpacity: 0.24,
      backdropColor: 'rgba(184,116,42,0.13)',
      backdropBorderColor: 'rgba(184,116,42,0.22)',
    };
  }
  return {
    haloSize: 132,
    haloPeakOpacity: 0.58,
    backdropColor: null,
    backdropBorderColor: null,
  };
}

/**
 * 呼吸进度 0..1 -> halo 透明度比例，与全局呼吸时钟同曲线：
 * minRatio + (1 - minRatio) * progress^gamma (4s 周期由调用方动画保证)。
 */
export function computeArtifactBreathRatio(progress: number): number {
  const clamped = Math.min(1, Math.max(0, progress));
  const { breathMinRatio } = HOME_ARTIFACT;
  return breathMinRatio + (1 - breathMinRatio) * Math.pow(clamped, BREATHING_CLOCK.gamma);
}

/**
 * 首页双卡单卡内容区宽度：屏宽 - 左右 padding 18*2 - 双卡 gap 14，
 * 再除以 2 得单卡宽，减卡内 paddingHorizontal 14*2。
 */
export function getHomeQuickCardContentWidth(viewportWidth: number): number {
  return (viewportWidth - 18 * 2 - 14) / 2 - 14 * 2;
}
