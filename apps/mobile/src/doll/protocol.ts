/**
 * TimeMate × 陪伴玩偶（Doll Link）前端契约层。
 * 硬件侧接入真实 MQTT/API 通道后，仅需替换 DollTransport 实现，无需改动 UI 组件。
 *
 * doll-light-v5 票03（说明书对齐，Williams 修正覆盖旧票文）：
 * 命名睡前/入睡保留，想念/待配对/守夜按说明书；灯色唯一真源是
 * theme.dollLights，本文件不再维护第二张色表，也不再带解释小字。
 * App 内光效统一：8 灯点共用同一呼吸时钟同步闪烁，统一周期 4s、
 * 统一下限 0.15，亮度只由滑条控制（硬件固件仍按说明书各态参数）。
 * 例外：守夜全黑无光；想念是双脉事件波形，App 预览呼吸打底
 * 加双脉叠加（同步时钟不重置，固件仍按说明书纯双脉）；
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
    shortLabel: 'TA 在家',
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  out: {
    state: 'out',
    label: '出门',
    shortLabel: 'TA 出门',
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  presleep: {
    state: 'presleep',
    label: '睡前',
    shortLabel: 'TA 睡前',
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  sleep: {
    state: 'sleep',
    label: '入睡',
    shortLabel: 'TA 入睡',
    kind: 'state',
    breathingCurve: 'u^2.2',
    matrix: HEART_MATRIX_5X5,
  },
  miss: {
    state: 'miss',
    label: '想念',
    shortLabel: 'TA 想念',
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

/** 4 个真状态（后端 state 枚举；想念是事件、失联/待配对是系统态、守夜是覆盖开关）。 */
export type DollTrueState = 'home' | 'out' | 'presleep' | 'sleep';

/** 对方有效状态（服务端保鲜判定，含系统态，不含守夜/想念显示层）。 */
export type DollEffectiveState = DollTrueState | 'lost' | 'idle';

export interface DollPendingMiss {
  id: string;
  senderUserId: string;
  status: 'live' | 'stored';
  createdAt: string;
}

export interface DollMissReceipt {
  id: string | null;
  status: 'live' | 'stored';
}

export interface DollIncomingMiss {
  id: string;
  receivedAtMs: number;
}

export interface DollSnapshot {
  /**
   * 兼容派生字段：myDnd ? 'dnd' : (myState ?? 'idle')，
   * 本地预览点想念时短暂为 'miss'。新代码优先读 myState/myDnd。
   */
  myPresence: DollPresenceState;
  /**
   * 兼容派生字段（首页胶囊显示态，spec 优先级）：想念呈现期最高，
   * 其次对方守夜，高于状态显示（含 lost），最后 partnerEffective。
   */
  partnerPresence: DollPresenceState;
  /** 我的真状态；从未设置/未回填为 null。 */
  myState: DollTrueState | null;
  myDnd: boolean;
  partnerEffective: DollEffectiveState;
  partnerDnd: boolean;
  partnerBound: boolean;
  /** 我的玩偶绑定（后端 binding；本地/访客为 false）。 */
  bound: boolean;
  deviceLabel: string | null;
  pendingMiss: DollPendingMiss[];
  /** 正在双脉呈现的对方想念（8s 后 transport 清空回状态色）。 */
  incomingMiss: DollIncomingMiss | null;
  lastMissReceipt: DollMissReceipt | null;
  /** local=访客/未登录本地预览；remote=登录态后端真同步。 */
  mode: 'local' | 'remote';
  /** 未配对 403 等降级本地（对方失联、不报错刷屏，轮询恢复）。 */
  degraded: boolean;
  device: DollDeviceStatus;
  activePlaybackAuth: DollPlaybackAuthorization | null;
  lastWarmPatAt: number | null;
}

/** 由 snapshot 派生兼容显示态，transport 每次变更后统一调用。 */
export function deriveDollPresence(snapshot: DollSnapshot): DollSnapshot {
  return {
    ...snapshot,
    myPresence:
      snapshot.myPresence === 'miss' && snapshot.mode === 'local'
        ? 'miss'
        : snapshot.myDnd
          ? 'dnd'
          : (snapshot.myState ?? 'idle'),
    // spec 优先级：对方守夜 > 状态显示（含 lost）；想念呈现期仍最高。
    partnerPresence: snapshot.incomingMiss
      ? 'miss'
      : snapshot.partnerDnd
        ? 'dnd'
        : snapshot.partnerEffective,
  };
}

export interface DollTransport {
  getSnapshot: () => Promise<DollSnapshot>;
  setMyPresence: (state: DollPresenceState) => Promise<DollSnapshot>;
  setBrightness: (brightnessPercent: number) => Promise<DollSnapshot>;
  /** 轻拍与想念同一通道：返回本次 receipt（失败/降级为 null，不串旧）。 */
  sendPatWarmth: () => Promise<{
    snapshot: DollSnapshot;
    receipt: DollMissReceipt | null;
  }>;
  authorizeDollPlayback: (capsuleId: string) => Promise<DollPlaybackAuthorization>;
  /** 守夜开关（远程写后端，本地只改本地态）。 */
  setDnd?: (enabled: boolean) => Promise<DollSnapshot>;
  /** 发想念事件；本地预览 receipt 为 null（不发后端）。 */
  sendMiss?: () => Promise<{
    snapshot: DollSnapshot;
    receipt: DollMissReceipt | null;
  }>;
  /** 手动绑定/解绑（票06 连接页用；远程写后端）。 */
  setBinding?: (bound: boolean, deviceLabel?: string) => Promise<DollSnapshot>;
  /** 拉 me+partner+pending 回填（远程）；本地直接返回当前快照。 */
  refresh?: () => Promise<DollSnapshot>;
  /** 订阅异步变更（WS/轮询/想念到期）；返回退订函数。 */
  subscribe?: (listener: (snapshot: DollSnapshot) => void) => () => void;
}
