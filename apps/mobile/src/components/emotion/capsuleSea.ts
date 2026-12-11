/**
 * 情感胶囊「漂流瓶海」纯逻辑（timemate_ui.md §七）。
 *
 * 数据来源：prototype memories 中 kind=capsule 的条目 + 新寄出的胶囊
 * （sendCapsule 追加的 memory-capsule-latest）。不发明后端接口。
 *
 * MemoryEntry 本身没有时长 / 拆封状态字段，这些信息约定放在
 * `media`（Record<string, unknown>）里，后端同步时同样经 media 透传：
 *   media.durationSeconds?: number  语音时长（秒）
 *   media.opened?: boolean          是否已拆封
 *   media.openedAt?: string         拆开时刻 ISO（浮力沉降计时；缺失回退寄出时刻）
 *   media.listened?: boolean        是否已收听
 *   media.archived?: boolean        是否已归档
 *   media.audioUri?: string         可在手机上播放的原声音频 URI
 *   media.demo?: boolean            演示数据标记
 * 缺失字段的默认值见 capsuleBottleFromMemory，并在报告中写清。
 */
import type { EmotionKey, MemoryEntry } from '@/prototype/types';

export type CapsuleBottleState = 'unopened' | 'opened' | 'listened' | 'archived';

export type CapsuleLayer = 'surface' | 'shallows' | 'seabed' | 'mine';

export interface CapsuleBottle {
  id: string;
  sourceId: string;
  /** 'partner' = TA 寄来的海；'me' = 我寄出的（不进三层海景）。 */
  sender: 'partner' | 'me';
  senderName: string;
  durationSeconds: number;
  createdAt: string;
  /** 如 “11月12日 20:00”，由 createdAt 算出。 */
  dateLabel: string;
  emotion?: EmotionKey;
  opened: boolean;
  /** 拆开时刻 ISO；浮力定律按此沉降，缺失回退 createdAt。 */
  openedAt?: string | null;
  listened: boolean;
  archived: boolean;
  /** 演示数据标记（fixtures 里 media.demo=true 的条目）。 */
  demo: boolean;
  /** 手机可播的原声 URI；演示数据与旧条目一般没有。 */
  audioUri: string | null;
  /** 仅我寄出的胶囊在列表里展示正文预览（自己的信没有拆封冲突）。 */
  body: string;
}

export const SEA_QUOTAS = { surface: 8, shallows: 12, seabed: 32 } as const;

/**
 * 浮力定律阈值（Williams 2026-12-11 采纳 Gemini，取代纯年龄分层）：
 * 未拆永远浮海面（超 72h 只变呼吸与光色，不沉）；已拆按拆开时刻沉降——
 * 24h 内海面余温、1–7 天浅滩、7 天以上海底；手动归档任何时候海底。
 * 边界含上界：24h 整属海面，7 天整属浅滩。
 */
export const OVERDUE_UNREAD_MS = 72 * 60 * 60 * 1000;
export const OPENED_SURFACE_MS = 24 * 60 * 60 * 1000;
export const OPENED_SHALLOWS_MS = 7 * 24 * 60 * 60 * 1000;
/** 旧名保留兼容引用：海面阈值现为未拆静候线，浅滩阈值为已拆沉降线。 */
export const SURFACE_MAX_AGE_MS = OVERDUE_UNREAD_MS;
export const SHALLOWS_MAX_AGE_MS = OPENED_SHALLOWS_MS;

/** 海底场景最多渲染 12 枚胶囊体，其余经年轮册查看（配额 32 不变）。 */
export const SEABED_RENDER_LIMIT = 12;

/** 全层统一暖琥珀（v6 删状态色：雾蓝/雾绿/珊瑚全删，状态只由发光表达）。 */
export const CAPSULE_AMBER = '#FFB864';

/** 默认时长：旧条目 / 后端条目没有 media.durationSeconds 时取 30s（中瓶）。 */
export const DEFAULT_CAPSULE_DURATION_SECONDS = 30;

/** 我寄出的胶囊判定：新寄出的固定 id，以及默认昵称「晚晚」。 */
const MY_CAPSULE_IDS = new Set(['memory-capsule-latest', 'capsule-latest']);
const MY_OWNER_NAMES = new Set(['晚晚']);

/**
 * 瓶身高度按语音时长编码（§七）：<15s → 28px；15–40s → 36px；40–60s → 44px。
 * 超过 60s 也封顶 44px；非法/缺失时长按 30s（中瓶）处理。
 */
export function bottleHeightForDuration(durationSeconds: number): 28 | 36 | 44 {
  const seconds = Number.isFinite(durationSeconds) ? durationSeconds : 30;
  if (seconds < 15) return 28;
  if (seconds <= 40) return 36;
  return 44;
}

export function formatCapsuleDuration(durationSeconds: number): string {
  const total = Math.max(0, Math.round(durationSeconds));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatCapsuleDate(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function readMediaNumber(media: Record<string, unknown> | null, key: string): number | null {
  const value = media?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function readMediaBoolean(media: Record<string, unknown> | null, key: string): boolean {
  return media?.[key] === true;
}

function readMediaString(media: Record<string, unknown> | null, key: string): string | null {
  const value = media?.[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

/**
 * MemoryEntry → CapsuleBottle 的映射规则（审计见报告）：
 * - 发送者：id/sourceId 为 capsule-latest 或 ownerName 为「晚晚」→ 我；
 *   其余一律视为 TA 寄来的。
 * - 时长：media.durationSeconds；缺失 → 30s（中瓶）。
 * - 情绪：entry.emotion；缺失 → 不贴情绪贴纸（不猜）。
 * - opened/listened/archived：media 对应布尔值；缺失 → false。
 * - audioUri：media.audioUri；缺失 → null（手机上听给提示，不编造）。
 */
export function capsuleBottleFromMemory(entry: MemoryEntry): CapsuleBottle {
  const media = entry.media;
  const durationSeconds =
    readMediaNumber(media, 'durationSeconds') ?? DEFAULT_CAPSULE_DURATION_SECONDS;
  const sender: 'partner' | 'me' =
    MY_CAPSULE_IDS.has(entry.id) ||
    MY_CAPSULE_IDS.has(entry.sourceId) ||
    MY_OWNER_NAMES.has(entry.ownerName)
      ? 'me'
      : 'partner';
  return {
    id: entry.id,
    sourceId: entry.sourceId,
    sender,
    senderName: entry.ownerName,
    durationSeconds,
    createdAt: entry.createdAt,
    dateLabel: formatCapsuleDate(entry.createdAt),
    emotion: entry.emotion,
    opened: readMediaBoolean(media, 'opened'),
    openedAt: readMediaString(media, 'openedAt'),
    listened: readMediaBoolean(media, 'listened'),
    archived: readMediaBoolean(media, 'archived'),
    demo: readMediaBoolean(media, 'demo'),
    audioUri: readMediaString(media, 'audioUri'),
    body: entry.body,
  };
}

/** 瓶身状态优先级：归档 > 已听 > 已拆 > 未拆。 */
export function bottleStateFor(bottle: CapsuleBottle): CapsuleBottleState {
  if (bottle.archived) return 'archived';
  if (bottle.listened) return 'listened';
  if (bottle.opened) return 'opened';
  return 'unopened';
}

/** 状态标签：已拆与已听合并为「已拆封」，不分听没听（v6）。 */
export function capsuleStateLabel(state: CapsuleBottleState): string {
  switch (state) {
    case 'unopened':
      return '未拆封';
    case 'opened':
    case 'listened':
      return '已拆封';
    case 'archived':
      return '已归档';
  }
}

/**
 * 胶囊颜色全层统一暖琥珀，不做状态色区分（v6）。
 * 保留此函数签名供年轮册/我寄出的圆点与拆封浮层复用同一色。
 */
export function bottleColorForState(_state: CapsuleBottleState, _isDark: boolean): string {
  return CAPSULE_AMBER;
}

/**
 * 视觉态（Gemini 采纳批）：未拆亮核呼吸光晕；未拆超 72h 静候——呼吸变慢、
 * 光晕微偏暖珊瑚（仍浮海面）；已拆余烬——收大光晕、留静止微弱火星、
 * 瓶体透明度约 0.65（海底 0.52），安静但不熄死。
 */
export interface CapsuleVisualState {
  mode: 'bright' | 'ember';
  glowing: boolean;
  ember: boolean;
  overdue: boolean;
  intensity: number;
  opacity: number;
  breathPeriodMs: number;
  glowColor: string;
}

export const CAPSULE_GLOW_CORAL = '#F29B72';

export function capsuleVisualStateFor(
  bottle: CapsuleBottle,
  layer: CapsuleLayer,
  nowMs: number,
): CapsuleVisualState {
  const depthOpacity = layer === 'seabed' ? 0.52 : layer === 'shallows' ? 0.65 : 1;
  if (bottle.opened || bottle.archived) {
    return {
      mode: 'ember',
      glowing: false,
      ember: true,
      overdue: false,
      intensity: 0,
      opacity: layer === 'surface' ? 0.65 : depthOpacity,
      breathPeriodMs: 0,
      glowColor: CAPSULE_AMBER,
    };
  }
  const overdue = nowMs - new Date(bottle.createdAt).getTime() > OVERDUE_UNREAD_MS;
  const intensity =
    layer === 'surface' ? 1 : layer === 'shallows' ? 0.85 : layer === 'seabed' ? 0.45 : 0;
  return {
    mode: 'bright',
    glowing: intensity > 0,
    ember: false,
    overdue,
    intensity,
    opacity: depthOpacity,
    breathPeriodMs: overdue ? 5000 : 3200,
    glowColor: overdue ? CAPSULE_GLOW_CORAL : CAPSULE_AMBER,
  };
}

/** 发光语义兼容入口：未拆发光、已拆余烬无大光晕。 */
export function capsuleGlowFor(
  bottle: CapsuleBottle,
  layer: CapsuleLayer,
): { glowing: boolean; intensity: number } {
  const visual = capsuleVisualStateFor(bottle, layer, Date.now());
  return { glowing: visual.glowing, intensity: visual.intensity };
}

/** 访客空海欢迎瓶：1 枚未拆演示胶囊，可完整体验推近→拆封。 */
export const WELCOME_CAPSULE_ID = 'capsule-welcome-demo';

export function createWelcomeCapsule(nowMs: number): CapsuleBottle {
  const createdAt = new Date(nowMs).toISOString();
  return {
    id: WELCOME_CAPSULE_ID,
    sourceId: WELCOME_CAPSULE_ID,
    sender: 'partner',
    senderName: 'TimeMate',
    durationSeconds: 18,
    createdAt,
    dateLabel: formatCapsuleDate(createdAt),
    opened: false,
    openedAt: null,
    listened: false,
    archived: false,
    demo: true,
    audioUri: null,
    body: '欢迎来到漂流瓶海。这一枚是送给你的：以后 TA 寄来的心事，都会像这样漂在海面上，等你亲手拆开。',
  };
}

/**
 * 单枚胶囊的分层（浮力定律，Williams 2026-12-11 采纳 Gemini）：
 * - mine：我寄出的，独立展示，不进三层海景。
 * - 手动归档：任何时候海底。
 * - 未拆：永远浮海面（浮力），超龄不沉，只进静候视觉态。
 * - 已拆：按拆开时刻（openedAt，缺失回退寄出时刻）沉降——
 *   24h 内海面余温、1–7 天浅滩、7 天以上海底。
 */
export function capsuleLayerFor(bottle: CapsuleBottle, nowMs: number): CapsuleLayer {
  if (bottle.sender === 'me') return 'mine';
  if (bottle.archived) return 'seabed';
  if (!bottle.opened) return 'surface';
  const openedMs = bottle.openedAt
    ? new Date(bottle.openedAt).getTime()
    : new Date(bottle.createdAt).getTime();
  const ageMs = nowMs - (Number.isNaN(openedMs) ? new Date(bottle.createdAt).getTime() : openedMs);
  if (ageMs <= OPENED_SURFACE_MS) return 'surface';
  if (ageMs <= OPENED_SHALLOWS_MS) return 'shallows';
  return 'seabed';
}

/** 海底渲染拆分：最近 12 枚渲染为胶囊体，年轮册保留全部（入参已按新到旧排序）。 */
export function splitSeabedForRender(seabed: CapsuleBottle[]): {
  rendered: CapsuleBottle[];
  yearbook: CapsuleBottle[];
} {
  return { rendered: seabed.slice(0, SEABED_RENDER_LIMIT), yearbook: seabed };
}

export interface CapsuleSea {
  surface: CapsuleBottle[];
  shallows: CapsuleBottle[];
  seabed: CapsuleBottle[];
  mine: CapsuleBottle[];
}

/**
 * 三层分流：按创建时间倒序（越新越靠前），各层按配额截断
 * （surface 8 / shallows 12 / seabed 32，上限不是必须填满）。
 */
export function classifyCapsuleSea(bottles: CapsuleBottle[], nowMs: number): CapsuleSea {
  const sorted = [...bottles].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  const sea: CapsuleSea = { surface: [], shallows: [], seabed: [], mine: [] };
  for (const bottle of sorted) {
    const layer = capsuleLayerFor(bottle, nowMs);
    if (layer === 'surface' && sea.surface.length < SEA_QUOTAS.surface) {
      sea.surface.push(bottle);
    } else if (layer === 'shallows' && sea.shallows.length < SEA_QUOTAS.shallows) {
      sea.shallows.push(bottle);
    } else if (layer === 'seabed' && sea.seabed.length < SEA_QUOTAS.seabed) {
      sea.seabed.push(bottle);
    } else if (layer === 'mine') {
      sea.mine.push(bottle);
    }
  }
  return sea;
}
