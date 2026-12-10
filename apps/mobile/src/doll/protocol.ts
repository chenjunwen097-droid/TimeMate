/**
 * TimeMate × 陪伴玩偶（Doll Link）前端契约层。
 * 硬件侧接入真实 MQTT/API 通道后，仅需替换 DollTransport 实现，无需改动 UI 组件。
 *
 * doll-light-v5 票03（说明书对齐，Williams 修正覆盖旧票文）：
 * 命名睡前/入睡保留，想念/待配对/守夜按说明书；灯色唯一真源是
 * theme.dollLights，本文件不再维护第二张色表，也不再带解释小字。
 * App 内光效统一：8 灯点共用同一呼吸时钟同步闪烁，统一周期 4s、
 * 统一下限 0.15，亮度只由滑条控制（硬件固件仍按说明书各态参数）。
 * 例外：守夜全黑无光、想念是双脉事件波形不参与同步呼吸；
 * 待配对参与同步呼吸（不再静止）。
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

/**
 * 8 态性质：state=真状态（可选并保持选中）；event=想念事件
 * （点按发事件、不保持选中）；system=失联/待配对（系统态，不可选）；
 * override=守夜本地覆盖开关（不覆盖真状态本身）。
 */
export type DollPresenceKind = 'state' | 'event' | 'system' | 'override';

/** App 内统一呼吸周期（秒）：8 灯点与大爱心共用同一时钟、同相位。 */
export const DOLL_UNIFIED_BREATH_PERIOD_SECONDS = 4;
/** App 内统一呼吸下限：呼吸谷值不低于峰值的 15%（守夜全黑除外）。 */
export const DOLL_UNIFIED_BREATH_FLOOR = 0.15;
/** 想念事件总时长（ms）：双脉亮起后 8s 回到原状态。 */
export const DOLL_MISS_EVENT_DURATION_MS = 8000;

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
  kind: DollPresenceKind;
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
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  out: {
    state: 'out',
    label: '出门',
    shortLabel: 'TA 出门 · 微光',
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  presleep: {
    state: 'presleep',
    label: '睡前',
    shortLabel: 'TA 睡前 · 烛光',
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  sleep: {
    state: 'sleep',
    label: '入睡',
    shortLabel: 'TA 入睡 · 月光',
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  miss: {
    state: 'miss',
    label: '想念',
    shortLabel: 'TA 想念 · 暖灯',
    kind: 'event',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  lost: {
    state: 'lost',
    label: '失联',
    shortLabel: 'TA 失联',
    kind: 'system',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  idle: {
    state: 'idle',
    label: '待配对',
    shortLabel: 'TA 待配对',
    kind: 'system',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  dnd: {
    state: 'dnd',
    label: '守夜',
    shortLabel: 'TA 守夜',
    kind: 'override',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
};

// 展示顺序（v5 票03）：想念、出门、睡前、入睡、在家、失联、待配对、守夜。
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

/** 卡片是否可点：真状态/想念事件/守夜开关可点，失联/待配对不可选。 */
export function isDollPresencePressable(state: DollPresenceState): boolean {
  return DOLL_PRESENCE_META[state].kind !== 'system';
}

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
