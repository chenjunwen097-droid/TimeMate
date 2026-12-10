/**
 * TimeMate × 陪伴玩偶（Doll Link）前端契约层。
 * 硬件侧接入真实 MQTT/API 通道后，仅需替换 DollTransport 实现，无需改动 UI 组件。
 */

export type DollPresenceState =
  | 'home'
  | 'out'
  | 'presleep'
  | 'sleep'
  | 'miss'
  | 'lost'
  | 'idle'
  | 'dnd';

export type CapsuleOceanDepth = 'surface' | 'shallows' | 'seabed';

export type DollCapsuleStatus =
  | 'draft'
  | 'sealed'
  | 'drifting'
  | 'arrived'
  | 'authorized_doll_play'
  | 'opened'
  | 'archived';

export interface DollPresenceMeta {
  state: DollPresenceState;
  label: string;
  shortLabel: string;
  description: string;
  ledColor: string;
  breathingCurve: 'u^2.2';
  /** 5×5 WS2812 点阵（25 个像素，1=点亮，0=熄灭） */
  matrix: readonly number[];
}

/**
 * 第二轮打磨 §六：统一标准 5×5 对称爱心矩阵（16 颗亮灯 + 9 颗暗灯）。
 * 8 种状态共用此矩阵，仅灯珠颜色随状态变（颜色见 theme.dollLights）。
 */
export const HEART_MATRIX_5X5: readonly number[] = [
  0, 1, 0, 1, 0,
  1, 1, 1, 1, 1,
  1, 1, 1, 1, 1,
  0, 1, 1, 1, 0,
  0, 0, 1, 0, 0,
];

export const DOLL_PRESENCE_META: Record<DollPresenceState, DollPresenceMeta> = {
  home: {
    state: 'home',
    label: '在家',
    shortLabel: 'TA 在家 · 暖灯',
    description: '暖灯常亮 · 欢迎靠近',
    ledColor: '#F3CC8E',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  out: {
    state: 'out',
    label: '出门',
    shortLabel: 'TA 出门 · 微光',
    description: '柔白微光 · 离线待机',
    ledColor: '#AEA397',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  presleep: {
    state: 'presleep',
    label: '睡前',
    shortLabel: 'TA 睡前 · 烛光',
    description: '渐暗烛光 · 准备晚安',
    ledColor: '#DDA15E',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  sleep: {
    state: 'sleep',
    label: '入睡',
    shortLabel: 'TA 入睡 · 月光',
    description: '极暗月光 · 夜间静音',
    ledColor: '#7C93B0',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  miss: {
    state: 'miss',
    label: '想念',
    shortLabel: 'TA 想念 · 暖灯',
    description: '琥珀心跳 · 正在想你',
    ledColor: '#F3CC8E',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  lost: {
    state: 'lost',
    label: '失联',
    shortLabel: '玩偶重连中',
    description: '微弱蓝调 · 等待连接',
    ledColor: '#6B84A3',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  idle: {
    state: 'idle',
    label: '空闲',
    shortLabel: 'TA 空闲 · 呼吸',
    description: '浅雾呼吸 · 随时可聊',
    ledColor: '#6CA38E',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  dnd: {
    state: 'dnd',
    label: '勿扰',
    shortLabel: 'TA 勿扰 · 静默',
    description: '深紫静默 · 专注休息',
    ledColor: '#C9828D',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
};

// 展示顺序：想念与在家互换位置（Williams 2026-12-11），状态值/协议不变。
export const DOLL_PRESENCE_LIST: readonly DollPresenceMeta[] = [
  DOLL_PRESENCE_META.miss,
  DOLL_PRESENCE_META.out,
  DOLL_PRESENCE_META.presleep,
  DOLL_PRESENCE_META.sleep,
  DOLL_PRESENCE_META.home,
  DOLL_PRESENCE_META.lost,
  DOLL_PRESENCE_META.idle,
  DOLL_PRESENCE_META.dnd,
];

export interface DollDeviceStatus {
  paired: boolean;
  online: boolean;
  batteryPercent: number;
  brightnessPercent: number;
  firmwareVersion: string;
  protocolVersion: string;
}

export interface DollPlaybackAuthorization {
  capsuleId: string;
  expiresAtMs: number;
}

export interface DollSnapshot {
  myPresence: DollPresenceState;
  partnerPresence: DollPresenceState;
  device: DollDeviceStatus;
  activePlaybackAuth: DollPlaybackAuthorization | null;
  lastWarmPatAt: number | null;
}

export interface DollTransport {
  getSnapshot: () => Promise<DollSnapshot>;
  setMyPresence: (state: DollPresenceState) => Promise<DollSnapshot>;
  setBrightness: (brightnessPercent: number) => Promise<DollSnapshot>;
  sendPatWarmth: () => Promise<DollSnapshot>;
  authorizeDollPlayback: (capsuleId: string) => Promise<DollPlaybackAuthorization>;
}
