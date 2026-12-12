/**
 * 状态光颜色单一事实源（2026-12-12 晚 Williams 重新定义：
 * 状态的光不是爱心内部的颜色，而是中下部边缘的颜色，深浅
 * 模式都改）。
 *
 * DOLL_STATE_LIGHT_COLORS = 爱心资产中下部边缘采样色
 * （gen_assets_bear.py edge_sample 输出），是状态光的定义色。
 * 光点核心（kernel）与芯层（glow）以此为基准统一：
 * - 深色：核心与芯层直接用定义色；
 * - 浅色：清晰度增强保留（e621be8，近白底可辨）——核心 =
 *   定义色向芯层深色混 35%（与定义色差实测 41–59），芯层 =
 *   同色相加深增饱和（色差 117–166），色相基准均为边缘色。
 * 守夜黑芯、失联灰语义保留。资产重生成后须同步更新本表，
 * 像素检查（dollVisualV6）会验定义色与资产边缘采样色差。
 */
import type { DollPresenceState } from './protocol';

/** 状态光定义色：爱心中下部边缘采样色（深浅本体一致，同值）。 */
export const DOLL_STATE_LIGHT_COLORS: Record<DollPresenceState, string> = {
  home: '#FFC28A',
  out: '#86E4BE',
  presleep: '#9AC0F1',
  sleep: '#FFC28A',
  miss: '#FFADC1',
  lost: '#BFBFBF',
  idle: '#FFC28A',
  dnd: '#000000',
};

export const DOLL_CORE_COLORS: Record<
  'dark' | 'light',
  Record<DollPresenceState, string>
> = {
  // 深色核心 = 状态光定义色（中下部边缘色）。
  dark: { ...DOLL_STATE_LIGHT_COLORS },
  // 浅色核心 = 定义色向浅色芯层深色混 35%，贴近白底可分辨。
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

export const DOLL_GLOW_COLORS: Record<
  'dark' | 'light',
  Record<DollPresenceState, string>
> = {
  // 深色芯层 = 状态光定义色（中下部边缘色）。
  dark: { ...DOLL_STATE_LIGHT_COLORS },
  // 浅色芯层同色相加深增饱和：与近白卡底对比度 ≥2.3，
  // 失联灰加深到清晰可辨。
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
  state: DollPresenceState,
): { coreColor: string; glowColor: string } {
  const mode = isDark ? 'dark' : 'light';
  return {
    coreColor: DOLL_CORE_COLORS[mode][state],
    glowColor: DOLL_GLOW_COLORS[mode][state],
  };
}
