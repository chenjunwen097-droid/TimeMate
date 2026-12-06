import type { ImageSourcePropType } from 'react-native';

import type { ResolvedRoomScene, RoomAtmosphere } from '@/api/room';

export const ROOM_ASPECT_RATIO = 1920 / 1072;

export const ROOM_OVERVIEW_COVER: ImageSourcePropType = require('../../assets/room/room-overview-cover.webp');

export const ROOM_BACKDROPS: Record<ResolvedRoomScene, ImageSourcePropType> = {
  morning_glow: require('../../assets/room/study-morning-glow.webp'),
  sunny_afternoon: require('../../assets/room/study-sunny-afternoon.webp'),
  sunset_blush: require('../../assets/room/study-sunset-blush.webp'),
  warm_lamp: require('../../assets/room/study-warm-lamp.webp'),
  rainy_night: require('../../assets/room/study-rainy-night.webp'),
};

export interface RoomSceneMeta {
  key: ResolvedRoomScene;
  label: string;
  shortLabel: string;
  timeHint: string;
  lampLit: boolean;
  sunbeamColor: string | null;
  wallShimmerColor: string;
  deskGlowColor: string;
  dustColor: string;
  hasClouds: boolean;
  hasRain: boolean;
  hasBokeh: boolean;
}

export const ROOM_SCENE_META: Record<ResolvedRoomScene, RoomSceneMeta> = {
  morning_glow: {
    key: 'morning_glow',
    label: '清晨微光',
    shortLabel: '清晨',
    timeHint: '06:00–10:59',
    lampLit: true,
    sunbeamColor: 'rgba(255, 226, 174, 0.22)',
    wallShimmerColor: 'rgba(255, 214, 152, 0.16)',
    deskGlowColor: 'rgba(255, 218, 160, 0.16)',
    dustColor: '#FFE8BA',
    hasClouds: false,
    hasRain: false,
    hasBokeh: false,
  },
  sunny_afternoon: {
    key: 'sunny_afternoon',
    label: '晴空午后',
    shortLabel: '午后',
    timeHint: '11:00–16:59',
    lampLit: false,
    sunbeamColor: 'rgba(255, 250, 236, 0.14)',
    wallShimmerColor: 'rgba(216, 236, 255, 0.12)',
    deskGlowColor: 'rgba(255, 245, 224, 0.14)',
    dustColor: '#FFFDF4',
    hasClouds: true,
    hasRain: false,
    hasBokeh: false,
  },
  sunset_blush: {
    key: 'sunset_blush',
    label: '红晕晚霞',
    shortLabel: '晚霞',
    timeHint: '17:00–19:59',
    lampLit: true,
    sunbeamColor: 'rgba(255, 164, 146, 0.22)',
    wallShimmerColor: 'rgba(244, 150, 134, 0.18)',
    deskGlowColor: 'rgba(255, 176, 138, 0.18)',
    dustColor: '#FFD1BF',
    hasClouds: false,
    hasRain: false,
    hasBokeh: true,
  },
  warm_lamp: {
    key: 'warm_lamp',
    label: '深夜暖灯',
    shortLabel: '深夜',
    timeHint: '20:00–05:59',
    lampLit: true,
    sunbeamColor: null,
    wallShimmerColor: 'rgba(221, 161, 94, 0.08)',
    deskGlowColor: 'rgba(240, 176, 98, 0.20)',
    dustColor: '#F4C98B',
    hasClouds: false,
    hasRain: false,
    hasBokeh: true,
  },
  rainy_night: {
    key: 'rainy_night',
    label: '雨夜窗景',
    shortLabel: '雨夜',
    timeHint: '随时切换',
    lampLit: true,
    sunbeamColor: null,
    wallShimmerColor: 'rgba(118, 166, 214, 0.12)',
    deskGlowColor: 'rgba(235, 168, 92, 0.18)',
    dustColor: '#CFE4FF',
    hasClouds: false,
    hasRain: true,
    hasBokeh: true,
  },
};

export const ATMOSPHERE_OPTIONS: {
  key: RoomAtmosphere;
  label: string;
  subtitle: string;
}[] = [
  { key: 'auto', label: '自动跟随时间', subtitle: '按本地时间流转晨昏' },
  { key: 'morning_glow', label: '清晨微光', subtitle: '06:00–10:59 · 晨光斜照' },
  { key: 'sunny_afternoon', label: '晴空午后', subtitle: '11:00–16:59 · 蓝天流云' },
  { key: 'sunset_blush', label: '红晕晚霞', subtitle: '17:00–19:59 · 玫瑰暮色' },
  { key: 'warm_lamp', label: '深夜暖灯', subtitle: '20:00–05:59 · 琥珀守候' },
  { key: 'rainy_night', label: '雨夜窗景', subtitle: '专属情绪 · 细雨微凉' },
];

export function resolveRoomScene(
  atmosphere: RoomAtmosphere,
  now: Date = new Date(),
): ResolvedRoomScene {
  if (atmosphere !== 'auto') {
    return atmosphere;
  }
  const hour = now.getHours();
  if (hour >= 6 && hour < 11) {
    return 'morning_glow';
  }
  if (hour >= 11 && hour < 17) {
    return 'sunny_afternoon';
  }
  if (hour >= 17 && hour < 20) {
    return 'sunset_blush';
  }
  return 'warm_lamp';
}

export type RoomHotspotId =
  | 'photo_wall'
  | 'window_atmosphere'
  | 'warm_lamp'
  | 'film_canister'
  | 'diary_notebook'
  | 'mamai_shelf';

export interface RoomHotspotConfig {
  id: RoomHotspotId;
  label: string;
  hint: string;
  /** Normalized 0..1 coordinates on the 1920x1072 room canvas */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Preferred horizontal pan focus (0 = far left, 0.5 = center, 1 = far right) */
  focusRatio: number;
}

export const ROOM_HOTSPOTS: RoomHotspotConfig[] = [
  {
    id: 'photo_wall',
    label: '晾片照片墙',
    hint: '翻转看背面故事',
    x: 0.01,
    y: 0.16,
    width: 0.24,
    height: 0.38,
    focusRatio: 0.05,
  },
  {
    id: 'window_atmosphere',
    label: '窗景与氛围',
    hint: '切换天色与光影',
    x: 0.35,
    y: 0.06,
    width: 0.31,
    height: 0.50,
    focusRatio: 0.5,
  },
  {
    id: 'warm_lamp',
    label: '书桌暖灯',
    hint: '轻触为 TA 留一盏灯',
    x: 0.61,
    y: 0.34,
    width: 0.14,
    height: 0.38,
    focusRatio: 0.65,
  },
  {
    id: 'film_canister',
    label: '胶片暗盒',
    hint: '拉片举灯显影冲印',
    x: 0.19,
    y: 0.68,
    width: 0.11,
    height: 0.15,
    focusRatio: 0.22,
  },
  {
    id: 'diary_notebook',
    label: '私密日记',
    hint: '只属于自己的信纸',
    x: 0.30,
    y: 0.71,
    width: 0.27,
    height: 0.18,
    focusRatio: 0.45,
  },
  {
    id: 'mamai_shelf',
    label: '麦麦书架',
    hint: '找麦麦聊聊心事',
    x: 0.79,
    y: 0.24,
    width: 0.20,
    height: 0.46,
    focusRatio: 0.96,
  },
];

/** Exact normalized positions of the 7 wooden clips on the left wall dual twine clothesline */
export const CLOTHESLINE_SLOTS: { x: number; y: number; tiltDeg: number }[] = [
  { x: 0.052, y: 0.205, tiltDeg: -5 },
  { x: 0.132, y: 0.252, tiltDeg: 3 },
  { x: 0.174, y: 0.258, tiltDeg: -3 },
  { x: 0.212, y: 0.246, tiltDeg: 4 },
  { x: 0.066, y: 0.484, tiltDeg: 4 },
  { x: 0.118, y: 0.486, tiltDeg: -4 },
  { x: 0.194, y: 0.452, tiltDeg: 5 },
];
