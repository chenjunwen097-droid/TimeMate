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

export const SURFACE_MAX_AGE_MS = 72 * 60 * 60 * 1000;
export const SHALLOWS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
export const SEABED_AGE_MS = 30 * 24 * 60 * 60 * 1000;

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

export function capsuleStateLabel(state: CapsuleBottleState): string {
  switch (state) {
    case 'unopened':
      return '未拆封';
    case 'opened':
      return '已拆封未听';
    case 'listened':
      return '已听';
    case 'archived':
      return '已归档';
  }
}

/**
 * 瓶色按状态（§七）：
 * 未拆琥珀 #FFB864；已拆雾蓝 深色 #7C9FD6 / 浅色 #5A82BD；
 * 已听雾绿 深色 #6FCB9A / 浅色 #3D9174；
 * 归档珊瑚 深色 #E07A6B / 浅色 #CC6556。
 */
export function bottleColorForState(state: CapsuleBottleState, isDark: boolean): string {
  switch (state) {
    case 'unopened':
      return '#FFB864';
    case 'opened':
      return isDark ? '#7C9FD6' : '#5A82BD';
    case 'listened':
      return isDark ? '#6FCB9A' : '#3D9174';
    case 'archived':
      return isDark ? '#E07A6B' : '#CC6556';
  }
}

/**
 * 单枚胶囊的分层（§七 + 兜底规则）：
 * - mine：我寄出的，独立展示，不进三层海景。
 * - surface：TA 寄来、未拆、72h 内。
 * - shallows：TA 寄来、已拆未听、7 天内。
 * - seabed：TA 寄来、已归档，或 30 天以上，或已听完，或已拆超 7 天，
 *   或未拆但已超 72h（说明书未覆盖的旧未拆瓶，沉底待处理，不丢弃）。
 */
export function capsuleLayerFor(bottle: CapsuleBottle, nowMs: number): CapsuleLayer {
  if (bottle.sender === 'me') return 'mine';
  const ageMs = nowMs - new Date(bottle.createdAt).getTime();
  if (bottle.archived || ageMs > SEABED_AGE_MS || bottle.listened) return 'seabed';
  if (!bottle.opened) {
    return ageMs <= SURFACE_MAX_AGE_MS ? 'surface' : 'seabed';
  }
  return ageMs <= SHALLOWS_MAX_AGE_MS ? 'shallows' : 'seabed';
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
