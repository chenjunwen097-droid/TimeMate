/**
 * 灯点核心色单一事实源（2026-12-12 Williams：光点更鲜艳，且
 * 状态卡光点颜色与爱心中心颜色统一、不要太大色差）。
 *
 * DOLL_CORE_COLORS = 爱心资产中心采样色（gen_assets_bear.py 输出），
 * 光点内核（kernel）用此色，与大爱心中心同色。小熊式核心近白
 * 带状态色 tint，光点内核随之近白。
 * DOLL_GLOW_COLORS = 光点芯层增艳色（状态色基础上提饱和）。
 * 守夜黑芯、失联灰语义保留。资产重生成后须同步更新本表，
 * 像素检查（dollVisualV6）会验核心色与资产中心色差。
 *
 * 2026-12-12 晚 Williams 定小熊式灯光（看对比图批准）：核心
 * 近白、状态色在边缘带、光晕溢出轮廓扩散，深浅同一套资产
 * 字节一致。随后 Williams 反馈爱心过关、浅色 8 状态光点不
 * 清晰（近白核贴近白底隐形）：浅色光点单独增强——核心色向
 * 芯层增艳色加深（与爱心中心色差实测 59–79、失联灰 118，
 * 清晰优先）、芯层增艳色再加深增饱和；深色双色保持小熊式
 * 原值不改。爱心本体深浅统一不动。
 */
import type { DollPresenceState } from './protocol';

export const DOLL_CORE_COLORS: Record<
  'dark' | 'light',
  Record<DollPresenceState, string>
> = {
  dark: {
    home: '#FFF1E4',
    out: '#E3F9F0',
    presleep: '#E8F0FC',
    sleep: '#FFF1E4',
    miss: '#FFECF1',
    lost: '#F0F0F0',
    idle: '#FFF1E4',
    dnd: '#000000',
  },
  // 浅色核心色 = 爱心中心色向浅色芯层色混合约 30–35%（失联
  // 55%），贴近白底可分辨；与爱心中心色差见文件头说明。
  light: {
    home: '#FACB9F',
    out: '#A6E0C7',
    presleep: '#B5CDF1',
    sleep: '#FACB9F',
    miss: '#FDBDCE',
    lost: '#ACACAC',
    idle: '#FACB9F',
    dnd: '#000000',
  },
};

export const DOLL_GLOW_COLORS: Record<
  'dark' | 'light',
  Record<DollPresenceState, string>
> = {
  dark: {
    home: '#FF9E45',
    out: '#3ED598',
    presleep: '#5E9BEA',
    sleep: '#FF9E45',
    miss: '#FF7D9C',
    lost: '#9A9A9A',
    idle: '#FF9E45',
    dnd: '#000000',
  },
  // 浅色芯层加深增饱和：与近白卡底对比度 ≥2.3（旧值约
  // 1.6–2.0 糊底），失联灰加深到清晰可辨。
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

/** 按主题取光点双色：内核=爱心中心色，芯层=增艳色。 */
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
