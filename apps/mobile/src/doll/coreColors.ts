/**
 * 灯点核心色单一事实源（2026-12-12 Williams：光点更鲜艳，且
 * 状态卡光点颜色与爱心中心颜色统一、不要太大色差）。
 *
 * DOLL_CORE_COLORS = 爱心资产中心采样色（gen_assets_v4.py 输出，
 * 深浅分别采样），光点内核（kernel）用此色，与大爱心中心同色。
 * DOLL_GLOW_COLORS = 光点芯层增艳色：浅色在状态色基础上提饱和，
 * 深色保持说明书色表（theme.dollLights）不变。守夜黑芯、失联
 * 灰语义保留。资产重生成后须同步更新本表，像素检查
 * （dollVisualV6）会验核心色与资产中心色差。
 */
import type { DollPresenceState } from './protocol';

export const DOLL_CORE_COLORS: Record<
  'dark' | 'light',
  Record<DollPresenceState, string>
> = {
  dark: {
    home: '#F1C7A0',
    out: '#A5D6BC',
    presleep: '#ACBEDC',
    sleep: '#F1C7A0',
    miss: '#F1BCC7',
    lost: '#989898',
    idle: '#F1C7A0',
    dnd: '#000000',
  },
  light: {
    home: '#FCE0C5',
    out: '#C5FCDF',
    presleep: '#D7E5FD',
    sleep: '#FCE0C5',
    miss: '#FDD7DF',
    lost: '#E6E6E6',
    idle: '#FCE0C5',
    dnd: '#000000',
  },
};

export const DOLL_GLOW_COLORS: Record<
  'dark' | 'light',
  Record<DollPresenceState, string>
> = {
  dark: {
    home: '#FFB067',
    out: '#6FCB9A',
    presleep: '#7C9FD6',
    sleep: '#FFB067',
    miss: '#FF9AB0',
    lost: '#585858',
    idle: '#FFB067',
    dnd: '#000000',
  },
  light: {
    home: '#FF9E45',
    out: '#3ED598',
    presleep: '#5E9BEA',
    sleep: '#FF9E45',
    miss: '#FF7D9C',
    lost: '#9A9A9A',
    idle: '#FF9E45',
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
