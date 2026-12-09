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

export const DOLL_PRESENCE_META: Record<DollPresenceState, DollPresenceMeta> = {
  home: {
    state: 'home',
    label: '在家 home',
    shortLabel: 'TA 在家 · 暖灯',
    description: '暖灯常亮 · 欢迎靠近',
    ledColor: '#F3CC8E',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 0, 1, 0, 0,
      0, 1, 1, 1, 0,
      1, 1, 1, 1, 1,
      0, 1, 0, 1, 0,
      0, 1, 1, 1, 0,
    ],
  },
  out: {
    state: 'out',
    label: '出门 out',
    shortLabel: 'TA 出门 · 微光',
    description: '柔白微光 · 离线待机',
    ledColor: '#AEA397',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 0, 1, 0, 0,
      0, 1, 0, 1, 0,
      1, 0, 1, 0, 1,
      0, 0, 1, 0, 0,
      0, 0, 1, 0, 0,
    ],
  },
  presleep: {
    state: 'presleep',
    label: '睡前 presleep',
    shortLabel: 'TA 睡前 · 烛光',
    description: '渐暗烛光 · 准备晚安',
    ledColor: '#DDA15E',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 0, 1, 0, 0,
      0, 1, 1, 0, 0,
      0, 1, 1, 1, 0,
      0, 1, 1, 1, 0,
      0, 0, 0, 0, 0,
    ],
  },
  sleep: {
    state: 'sleep',
    label: '入睡 sleep',
    shortLabel: 'TA 入睡 · 月光',
    description: '极暗月光 · 夜间静音',
    ledColor: '#7C93B0',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 1, 1, 0, 0,
      1, 1, 0, 0, 0,
      1, 1, 0, 0, 0,
      0, 1, 1, 0, 0,
      0, 0, 0, 0, 0,
    ],
  },
  miss: {
    state: 'miss',
    label: '想念 miss',
    shortLabel: 'TA 想念 · 暖灯',
    description: '琥珀心跳 · 正在想你',
    ledColor: '#F3CC8E',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 1, 0, 1, 0,
      1, 1, 1, 1, 1,
      1, 1, 1, 1, 1,
      0, 1, 1, 1, 0,
      0, 0, 1, 0, 0,
    ],
  },
  lost: {
    state: 'lost',
    label: '失联 lost',
    shortLabel: '玩偶重连中',
    description: '微弱蓝调 · 等待连接',
    ledColor: '#6B84A3',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 1, 1, 1, 0,
      1, 0, 0, 0, 1,
      0, 0, 1, 1, 0,
      0, 0, 0, 0, 0,
      0, 0, 1, 0, 0,
    ],
  },
  idle: {
    state: 'idle',
    label: '空闲 idle',
    shortLabel: 'TA 空闲 · 呼吸',
    description: '浅雾呼吸 · 随时可聊',
    ledColor: '#6CA38E',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 0, 0, 0, 0,
      0, 1, 1, 1, 0,
      0, 1, 1, 1, 0,
      0, 1, 1, 1, 0,
      0, 0, 0, 0, 0,
    ],
  },
  dnd: {
    state: 'dnd',
    label: '勿扰 dnd',
    shortLabel: 'TA 勿扰 · 静默',
    description: '深紫静默 · 专注休息',
    ledColor: '#C9828D',
    breathingCurve: 'u^2.2',
    matrix: [
      0, 0, 0, 0, 0,
      0, 0, 0, 0, 0,
      1, 1, 1, 1, 1,
      0, 0, 0, 0, 0,
      0, 0, 0, 0, 0,
    ],
  },
};

export const DOLL_PRESENCE_LIST: readonly DollPresenceMeta[] = [
  DOLL_PRESENCE_META.home,
  DOLL_PRESENCE_META.out,
  DOLL_PRESENCE_META.presleep,
  DOLL_PRESENCE_META.sleep,
  DOLL_PRESENCE_META.miss,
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
