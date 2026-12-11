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
 * 纯年龄分层阈值（Williams 2026-12-11 定，取代旧状态分层；集中一处）：
 * 寄出 72h 内都在海面（拆没拆都在），72h~7 天都在浅滩（拆没拆都在），
 * 7 天以上都在海底归档；手动归档任何年龄都海底；30 天总闸已取消。
 * 边界含上界：72h 整属海面，7 天整属浅滩。
 */
export const SURFACE_MAX_AGE_MS = 72 * 60 * 60 * 1000;
export const SHALLOWS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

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
 * 发光语义（v6）：未拆发光、拆完熄光；归档无光。
 * 海底未拆（超龄未拆）仍发光，但强度被深度压暗。
 */
export function capsuleGlowFor(
  bottle: CapsuleBottle,
  layer: CapsuleLayer,
): { glowing: boolean; intensity: number } {
  if (bottle.opened || bottle.archived) return { glowing: false, intensity: 0 };
  const intensity =
    layer === 'surface' ? 1 : layer === 'shallows' ? 0.85 : layer === 'seabed' ? 0.45 : 0;
  return { glowing: intensity > 0, intensity };
}

/**
 * 单枚胶囊的分层（纯年龄，Williams 2026-12-11 定）：
 * - mine：我寄出的，独立展示，不进三层海景。
 * - 手动归档：任何年龄都海底。
 * - surface：寄出 72h 内（含 72h 整），拆没拆、听没听都在。
 * - shallows：72h~7 天（含 7 天整），拆没拆都在；已听不触发海底。
 * - seabed：7 天以上。
 * 发光与否与分层解耦：未拆发光、已拆熄光（见 capsuleGlowFor）。
 */
export function capsuleLayerFor(bottle: CapsuleBottle, nowMs: number): CapsuleLayer {
  if (bottle.sender === 'me') return 'mine';
  if (bottle.archived) return 'seabed';
  const ageMs = nowMs - new Date(bottle.createdAt).getTime();
  if (ageMs <= SURFACE_MAX_AGE_MS) return 'surface';
  if (ageMs <= SHALLOWS_MAX_AGE_MS) return 'shallows';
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
