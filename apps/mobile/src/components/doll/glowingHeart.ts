/**
 * 玩偶灯语大爱心（v4 票07）纯函数层：轻拍膨胀、光波、亮度联动。
 *
 * 复用 heartMatrix.ts 的呼吸/脉冲/亮度合成（状态值、硬件映射与协议
 * 不变，5×5 矩阵仍只存在于 protocol 层）。本模块每个函数都带
 * 'worklet' 标记，且只调用同样带标记的函数——worklet 在 UI 线程
 * 同步调用普通 JS 函数会闪退（上一批教训，dollLightWorklet 守卫）。
 */
import {
  haloOpacityFor,
  haloScaleFor,
  ledBrightness01,
  pulseHighlightMixAt,
} from './heartMatrix';

/** 轻拍峰值膨胀倍率（规格：scale 1.0 → 1.12）。 */
export const HEART_PAT_PEAK_SCALE = 1.12;
/** 光波扩散时长（ms）：前 1200ms 内荡开并淡出。 */
export const HEART_RIPPLE_DURATION_MS = 1200;

function clamp01(value: number): number {
  'worklet';
  return Math.max(0, Math.min(1, value));
}

/**
 * 轻拍膨胀：无脉冲恒 1.0；0–300ms 冲至 1.12，300–700ms 保持峰值，
 * 700–2200ms 回落至 1.0（包络与高光混入同曲线）。
 */
export function heartPatScaleAt(pulseElapsedMs: number | null): number {
  'worklet';
  if (pulseElapsedMs == null) return 1;
  return 1 + (HEART_PAT_PEAK_SCALE - 1) * pulseHighlightMixAt(pulseElapsedMs);
}

/** 缓慢呼吸的微胀缩（0.985–1.015），不抢轻拍的膨胀。 */
export function heartBreathScaleFor(breath01: number): number {
  'worklet';
  return 0.985 + 0.03 * clamp01(breath01);
}

/** 心体总缩放 = 呼吸微胀缩 × 轻拍膨胀。 */
export function heartScaleFor(
  breath01: number,
  pulseElapsedMs: number | null,
): number {
  'worklet';
  return heartBreathScaleFor(breath01) * heartPatScaleAt(pulseElapsedMs);
}

function rippleProgressAt(pulseElapsedMs: number | null): number {
  'worklet';
  if (pulseElapsedMs == null || pulseElapsedMs < 0) return -1;
  return Math.min(1, pulseElapsedMs / HEART_RIPPLE_DURATION_MS);
}

/** 光波环不透明度：轻拍瞬间最亮，1200ms 淡尽；无脉冲不可见。 */
export function heartRippleOpacityAt(pulseElapsedMs: number | null): number {
  'worklet';
  const progress = rippleProgressAt(pulseElapsedMs);
  if (progress < 0) return 0;
  return 0.55 * (1 - progress);
}

/** 光波环缩放：自心体边缘向外荡开至 1.9×。 */
export function heartRippleScaleAt(pulseElapsedMs: number | null): number {
  'worklet';
  const progress = rippleProgressAt(pulseElapsedMs);
  if (progress < 0) return 1;
  return 1 + 0.9 * progress;
}

/**
 * 心体不透明度：亮度 × 呼吸 × 脉冲合成后垫 0.32 地板，
 * 最暗档仍是颗看得见的暖心、不黑成剪影。
 */
export function heartBodyOpacityFor(
  brightnessPercent: number,
  breath01: number,
  pulseElapsedMs: number | null,
): number {
  'worklet';
  return 0.32 + 0.68 * ledBrightness01(brightnessPercent, breath01, pulseElapsedMs);
}

/** Halo 不透明度：随亮度/呼吸/轻拍走，比点阵时代略放大一档。 */
export function heartHaloOpacityFor(
  brightnessPercent: number,
  breath01: number,
  pulseElapsedMs: number | null,
): number {
  'worklet';
  return Math.min(
    0.9,
    haloOpacityFor(brightnessPercent, breath01, pulseElapsedMs) * 1.2,
  );
}

/** Halo 半径倍率：亮度越高晕得越开，呼吸与轻拍同步胀缩（阻尼后用）。 */
export function heartHaloScaleFor(
  brightnessPercent: number,
  breath01: number,
  pulseElapsedMs: number | null,
): number {
  'worklet';
  return 0.72 + 0.38 * haloScaleFor(brightnessPercent, breath01, pulseElapsedMs);
}
