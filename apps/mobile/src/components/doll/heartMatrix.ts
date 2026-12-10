/**
 * 玩偶灯语页（light.tsx）纯函数层：爱心矩阵、§六灯色/呼吸表、脉冲曲线、
 * 亮度映射与 Slider 换算。
 *
 * 本模块不依赖 react-native，可直接进 Jest 单元测试；标记了 'worklet' 的
 * 函数同时可被 react-native-reanimated 的 useAnimatedStyle 调用。
 */
import { HEART_MATRIX_5X5, type DollPresenceState } from '@/doll/protocol';

export { HEART_MATRIX_5X5 };

/** §六新表：各状态爱心主灯色（与 theme.dollLights 同表，灯色与模式无关）。 */
export const DOLL_LIGHT_COLORS_SPEC: Record<DollPresenceState, string> = {
  home: '#FFB067',
  out: '#6FCB9A',
  presleep: '#7C9FD6',
  sleep: '#E09652',
  miss: '#FF9AB0',
  lost: '#8E95A0',
  idle: '#E5C38A',
  dnd: '#A67C96',
};

/** §六新表：各状态呼吸时长（秒），与 theme.dollBreathDurations 同表。 */
export const DOLL_BREATHING_SECONDS_SPEC: Record<DollPresenceState, number> = {
  home: 5.5,
  out: 4.2,
  presleep: 6.5,
  sleep: 8.0,
  miss: 4.5,
  lost: 6.0,
  idle: 5.5,
  dnd: 7.0,
};

/** 脉冲高光：藕粉 / 暖白（§六）。 */
export const PULSE_HIGHLIGHT_PINK = '#FFB4C4';
export const PULSE_HIGHLIGHT_WARM = '#FFE4B5';
/** 脉冲总时长 2200ms：0–300ms 抬亮，300–700ms 高位微颤，700–2200ms 回落。 */
export const PULSE_DURATION_MS = 2200;
export const PULSE_PEAK_MS = 300;
export const PULSE_TREMBLE_END_MS = 700;
/** 脉冲峰值倍率（绝对亮度另封顶 1.0，见 ledBrightness01）。 */
export const PULSE_PEAK_MULTIPLIER = 1.45;

/** 亮度 Slider 范围与默认（§六：10%–100%，默认 68%）。 */
export const BRIGHTNESS_MIN = 10;
export const BRIGHTNESS_MAX = 100;
export const BRIGHTNESS_DEFAULT = 68;

/**
 * 颜色解析：优先用 theme.dollLights（A 路已按 §六更新到位）；
 * 若 theme 仍是旧表（home 不是 §六值），回退到本地 §六常量兜底。
 */
export function resolveDollLightColor(
  themeColors: Record<DollPresenceState, string> | undefined,
  state: DollPresenceState,
): string {
  if (themeColors && themeColors.home === DOLL_LIGHT_COLORS_SPEC.home) {
    return themeColors[state] ?? DOLL_LIGHT_COLORS_SPEC[state];
  }
  return DOLL_LIGHT_COLORS_SPEC[state];
}

/**
 * 呼吸时长解析：优先用 theme.dollBreathDurations（A 路已按 §六更新到位）；
 * 若 theme 缺失或与 §六表不一致，回退到本地 §六常量兜底。
 */
export function resolveBreathSeconds(
  themeDurations: Record<DollPresenceState, number> | undefined,
  state: DollPresenceState,
): number {
  if (
    themeDurations &&
    themeDurations.home === DOLL_BREATHING_SECONDS_SPEC.home &&
    themeDurations.sleep === DOLL_BREATHING_SECONDS_SPEC.sleep
  ) {
    return themeDurations[state] ?? DOLL_BREATHING_SECONDS_SPEC[state];
  }
  return DOLL_BREATHING_SECONDS_SPEC[state];
}

/** 5×5 矩阵点亮数。 */
export function countLitCells(matrix: readonly number[]): number {
  return matrix.reduce((sum, cell) => sum + (cell ? 1 : 0), 0);
}

/** 校验 5×5 矩阵每行左右对称（爱心矩阵的定义性质）。 */
export function isMatrixRowSymmetric(matrix: readonly number[]): boolean {
  if (matrix.length !== 25) return false;
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      if (matrix[row * 5 + col] !== matrix[row * 5 + (4 - col)]) return false;
    }
  }
  return true;
}

/** 亮度钳制到 10–100 并取整。 */
export function clampBrightnessPercent(value: number): number {
  'worklet';
  if (!Number.isFinite(value)) return BRIGHTNESS_DEFAULT;
  return Math.max(
    BRIGHTNESS_MIN,
    Math.min(BRIGHTNESS_MAX, Math.round(value)),
  );
}

function easeOutCubic(t: number): number {
  'worklet';
  return 1 - (1 - t) * (1 - t) * (1 - t);
}

function easeInOutCubic(t: number): number {
  'worklet';
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) * (-2 * t + 2) * (-2 * t + 2) / 2;
}

/**
 * 脉冲亮度乘数（相对常规呼吸的倍率，1 = 无脉冲）：
 * - 0–300ms：1 → 1.45（easeOut 上冲）；
 * - 300–700ms：1.45 高位微颤 ±3.5%（心跳感，约 4 次颤动）；
 * - 700–2200ms：1.45 → 1 平滑回落（easeInOut）；
 * - ≥2200ms：1。
 */
export function pulseMultiplierAt(elapsedMs: number): number {
  'worklet';
  if (elapsedMs <= 0) return 1;
  if (elapsedMs < PULSE_PEAK_MS) {
    return 1 + (PULSE_PEAK_MULTIPLIER - 1) * easeOutCubic(elapsedMs / PULSE_PEAK_MS);
  }
  if (elapsedMs < PULSE_TREMBLE_END_MS) {
    const t = (elapsedMs - PULSE_PEAK_MS) / (PULSE_TREMBLE_END_MS - PULSE_PEAK_MS);
    return PULSE_PEAK_MULTIPLIER * (1 + 0.035 * Math.sin(t * Math.PI * 4));
  }
  if (elapsedMs < PULSE_DURATION_MS) {
    const t =
      (elapsedMs - PULSE_TREMBLE_END_MS) / (PULSE_DURATION_MS - PULSE_TREMBLE_END_MS);
    return 1 + (PULSE_PEAK_MULTIPLIER - 1) * (1 - easeInOutCubic(t));
  }
  return 1;
}

/**
 * 脉冲高光混入比例（0 = 原灯色，1 = 完全混入暖白/藕粉高光）：
 * 0–300ms 升至 1，300–700ms 保持 1，700–2200ms 回落至 0。
 */
export function pulseHighlightMixAt(elapsedMs: number): number {
  'worklet';
  if (elapsedMs <= 0) return 0;
  if (elapsedMs < PULSE_PEAK_MS) return easeOutCubic(elapsedMs / PULSE_PEAK_MS);
  if (elapsedMs < PULSE_TREMBLE_END_MS) return 1;
  if (elapsedMs < PULSE_DURATION_MS) {
    return (
      1 -
      easeInOutCubic(
        (elapsedMs - PULSE_TREMBLE_END_MS) /
          (PULSE_DURATION_MS - PULSE_TREMBLE_END_MS),
      )
    );
  }
  return 0;
}

/**
 * 合成单颗 LED 的最终亮度（0–1）：
 * 亮度% × 呼吸（0.55–1.0）× 脉冲乘数，绝对值封顶 1.0。
 * pulseElapsedMs 为 null 表示无脉冲。
 */
export function ledBrightness01(
  brightnessPercent: number,
  breath01: number,
  pulseElapsedMs: number | null,
): number {
  'worklet';
  const base = clampBrightnessPercent(brightnessPercent) / 100;
  const breath = 0.55 + 0.45 * Math.max(0, Math.min(1, breath01));
  const pulse = pulseElapsedMs == null ? 1 : pulseMultiplierAt(pulseElapsedMs);
  return Math.min(1, base * breath * pulse);
}

/** 光晕半径倍率：亮度越高光晕越大，呼吸与脉冲同步胀缩。 */
export function haloScaleFor(
  brightnessPercent: number,
  breath01: number,
  pulseElapsedMs: number | null,
): number {
  'worklet';
  const base = clampBrightnessPercent(brightnessPercent) / 100;
  const breath = Math.max(0, Math.min(1, breath01));
  const pulseBoost =
    pulseElapsedMs == null
      ? 1
      : 1 + 0.35 * ((pulseMultiplierAt(pulseElapsedMs) - 1) / (PULSE_PEAK_MULTIPLIER - 1));
  return (0.8 + 0.45 * base) * (0.94 + 0.12 * breath) * pulseBoost;
}

/** 光晕不透明度：随最终亮度走，暗灯几乎无晕、亮灯晕开。 */
export function haloOpacityFor(
  brightnessPercent: number,
  breath01: number,
  pulseElapsedMs: number | null,
): number {
  'worklet';
  const led = ledBrightness01(brightnessPercent, breath01, pulseElapsedMs);
  return 0.08 + 0.5 * led;
}

/** 把 #RRGGBB 或 rgba(r, g, b, a) 解析为 [r, g, b]，非法输入返回 null。 */
export function parseHexColor(hex: string): [number, number, number] | null {
  'worklet';
  const hexMatch = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (hexMatch) {
    const value = hexMatch[1];
    return [
      Number.parseInt(value.slice(0, 2), 16),
      Number.parseInt(value.slice(2, 4), 16),
      Number.parseInt(value.slice(4, 6), 16),
    ];
  }
  const rgbaMatch =
    /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i.exec(
      hex.trim(),
    );
  if (rgbaMatch) {
    return [
      Number.parseInt(rgbaMatch[1], 10),
      Number.parseInt(rgbaMatch[2], 10),
      Number.parseInt(rgbaMatch[3], 10),
    ];
  }
  return null;
}

/** 脉冲峰值高光色：灯色向藕粉/暖白高光混合（§六）。 */
export function pulseHighlightColor(color: string): string {
  const highlight = mixHex(PULSE_HIGHLIGHT_PINK, PULSE_HIGHLIGHT_WARM, 0.5);
  return mixHex(color, highlight, 0.6);
}

/** 两种 #RRGGBB 颜色按 t（0–1）线性混合，输出 rgba() 字符串。 */
export function mixHex(hexA: string, hexB: string, t: number): string {
  'worklet';
  const a = parseHexColor(hexA);
  const b = parseHexColor(hexB);
  if (!a || !b) return hexA;
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * clamped);
  const g = Math.round(a[1] + (b[1] - a[1]) * clamped);
  const bl = Math.round(a[2] + (b[2] - a[2]) * clamped);
  return `rgba(${r}, ${g}, ${bl}, 1)`;
}

/** Slider：轨道 x 坐标（0–width）换算为亮度值 10–100。 */
export function sliderValueFromX(x: number, width: number): number {
  if (!Number.isFinite(width) || width <= 0) return BRIGHTNESS_DEFAULT;
  const fraction = Math.max(0, Math.min(1, x / width));
  return clampBrightnessPercent(
    BRIGHTNESS_MIN + fraction * (BRIGHTNESS_MAX - BRIGHTNESS_MIN),
  );
}

/** Slider：亮度值 10–100 换算为轨道 x 坐标（0–width）。 */
export function sliderXFromValue(value: number, width: number): number {
  if (!Number.isFinite(width) || width <= 0) return 0;
  const clamped = clampBrightnessPercent(value);
  return ((clamped - BRIGHTNESS_MIN) / (BRIGHTNESS_MAX - BRIGHTNESS_MIN)) * width;
}
