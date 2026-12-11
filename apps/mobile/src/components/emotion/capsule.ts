/**
 * 情感胶囊纯逻辑（capsule-mailbox-v7：管理页，推翻漂流瓶海景）。
 *
 * 数据来源：prototype memories 中 kind=capsule 的条目 + 新寄出的胶囊
 * （sendCapsule 追加的 memory-capsule-latest）。后端接口不变。
 *
 * MemoryEntry 本身没有时长 / 拆封状态字段，这些信息约定放在
 * `media`（Record<string, unknown>）里，后端同步时同样经 media 透传：
 *   media.durationSeconds?: number  语音时长（秒）
 *   media.opened?: boolean          是否已拆封
 *   media.openedAt?: string         拆开时刻 ISO（归档计时；缺失回退寄出时刻）
 *   media.listened?: boolean        是否已收听
 *   media.archived?: boolean        是否已手动归档
 *   media.audioUri?: string         可在手机上播放的原声音频 URI
 *   media.demo?: boolean            演示数据标记
 * 缺失字段的默认值见 capsuleFromMemory。
 */
import type { EmotionKey, MemoryEntry } from '@/prototype/types';

export type CapsuleState = 'unopened' | 'opened' | 'listened' | 'archived';

export interface CapsuleEntry {
  id: string;
  sourceId: string;
  /** 'partner' = TA 寄来的；'me' = 我寄出的。 */
  sender: 'partner' | 'me';
  senderName: string;
  durationSeconds: number;
  createdAt: string;
  /** 如 “11月12日 20:00”，由 createdAt 算出。 */
  dateLabel: string;
  emotion?: EmotionKey;
  opened: boolean;
  /** 拆开时刻 ISO；已拆 7 天自动归档按此计时，缺失回退 createdAt。 */
  openedAt?: string | null;
  listened: boolean;
  archived: boolean;
  /** 演示数据标记（fixtures 里 media.demo=true 的条目）。 */
  demo: boolean;
  /** 手机可播的原声 URI；演示数据与旧条目一般没有。 */
  audioUri: string | null;
  /** 转写正文：未拆不外露，拆开后详情里看；我寄出的卡片可预览。 */
  body: string;
}

/** 未拆超 72h 静候：呼吸变慢、光晕微偏暖珊瑚（沿用 v6 视觉态）。 */
export const OVERDUE_UNREAD_MS = 72 * 60 * 60 * 1000;
/** 已拆超 7 天自动进年轮册（Williams 2026-12-11 按默认批）。 */
export const AUTO_ARCHIVE_AFTER_OPEN_MS = 7 * 24 * 60 * 60 * 1000;

/** 全站统一暖琥珀，不分状态色；状态只由发光与标签表达。 */
export const CAPSULE_AMBER = '#FFB864';
export const CAPSULE_GLOW_CORAL = '#F29B72';

/** 默认时长：旧条目 / 后端条目没有 media.durationSeconds 时取 30s（中档）。 */
export const DEFAULT_CAPSULE_DURATION_SECONDS = 30;

/** 我寄出的胶囊判定：新寄出的固定 id，以及默认昵称「晚晚」。 */
const MY_CAPSULE_IDS = new Set(['memory-capsule-latest', 'capsule-latest']);
const MY_OWNER_NAMES = new Set(['晚晚']);

/**
 * 胶囊大小按语音时长编码：<15s → 28；15–40s → 36；40s+ → 44。
 * 非法/缺失时长按 30s（中档）处理。卡片资产在此基础上放大渲染。
 */
export function capsuleHeightForDuration(durationSeconds: number): 28 | 36 | 44 {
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
 * MemoryEntry → CapsuleEntry 映射：
 * - 发送者：id/sourceId 为 capsule-latest 或 ownerName 为「晚晚」→ 我；
 *   其余一律视为 TA 寄来的。
 * - 时长：media.durationSeconds；缺失 → 30s（中档）。
 * - 情绪：entry.emotion；缺失 → 不贴情绪贴纸（不猜）。
 * - opened/listened/archived：media 对应布尔值；缺失 → false。
 * - audioUri：media.audioUri；缺失 → null（不编造播放）。
 */
export function capsuleFromMemory(entry: MemoryEntry): CapsuleEntry {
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

/**
 * 归档判定：手动归档（media.archived 或会话内手动）任何时候归档；
 * 已拆按拆开时刻（openedAt，缺失回退寄出时刻）超 7 天自动归档
 * （7 天整未归档）；未拆永不自动归档。
 */
export function capsuleIsArchived(entry: CapsuleEntry, nowMs: number): boolean {
  if (entry.archived) return true;
  if (!entry.opened) return false;
  const openedMs = entry.openedAt
    ? new Date(entry.openedAt).getTime()
    : new Date(entry.createdAt).getTime();
  const baseMs = Number.isNaN(openedMs) ? new Date(entry.createdAt).getTime() : openedMs;
  return nowMs - baseMs > AUTO_ARCHIVE_AFTER_OPEN_MS;
}

/** 状态优先级：归档 > 已听 > 已拆 > 未拆。nowMs 给定时含自动归档判定。 */
export function capsuleStateFor(entry: CapsuleEntry, nowMs?: number): CapsuleState {
  if (nowMs === undefined ? entry.archived : capsuleIsArchived(entry, nowMs)) {
    return 'archived';
  }
  if (entry.listened) return 'listened';
  if (entry.opened) return 'opened';
  return 'unopened';
}

/** 状态标签：已拆与已听合并为「已拆封」，不分听没听。 */
export function capsuleStateLabel(state: CapsuleState): string {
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
 * 视觉态：未拆亮核呼吸光晕；未拆超 72h 静候——呼吸变慢、光晕微偏
 * 暖珊瑚；已拆/已归档余烬——收大光晕、留静止微弱火星、透明度约
 * 0.65，安静但不熄死。「我寄出的」同口径：对方拆开后转余烬
 * （弱回执，不显示拆开时间）。
 */
export interface CapsuleVisualState {
  mode: 'bright' | 'ember';
  glowing: boolean;
  ember: boolean;
  overdue: boolean;
  opacity: number;
  breathPeriodMs: number;
  glowColor: string;
}

export function capsuleVisualStateFor(entry: CapsuleEntry, nowMs: number): CapsuleVisualState {
  if (entry.opened || entry.archived) {
    return {
      mode: 'ember',
      glowing: false,
      ember: true,
      overdue: false,
      opacity: 0.65,
      breathPeriodMs: 0,
      glowColor: CAPSULE_AMBER,
    };
  }
  const overdue = nowMs - new Date(entry.createdAt).getTime() > OVERDUE_UNREAD_MS;
  return {
    mode: 'bright',
    glowing: true,
    ember: false,
    overdue,
    opacity: 1,
    breathPeriodMs: overdue ? 5000 : 3200,
    glowColor: overdue ? CAPSULE_GLOW_CORAL : CAPSULE_AMBER,
  };
}

/** 访客空态欢迎胶囊：1 枚未拆演示胶囊，可完整体验拆封。 */
export const WELCOME_CAPSULE_ID = 'capsule-welcome-demo';

export function createWelcomeCapsule(nowMs: number): CapsuleEntry {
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
    body: '欢迎来到情感胶囊。这一枚是送给你的：以后 TA 寄来的心事，都会像这样安安静静地等你亲手拆开。',
  };
}

function byCreatedDesc(a: CapsuleEntry, b: CapsuleEntry): number {
  return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
}

export interface CapsulePartition {
  /** TA 寄来的、未归档（主列表）。 */
  incoming: CapsuleEntry[];
  /** 我寄出的（弱回执余烬，不自动归档隐藏）。 */
  mine: CapsuleEntry[];
  /** TA 寄来的已归档（年轮册）。 */
  archived: CapsuleEntry[];
}

/** 双 tab 分流：三组皆按寄出时间倒序。 */
export function partitionCapsules(entries: CapsuleEntry[], nowMs: number): CapsulePartition {
  const parts: CapsulePartition = { incoming: [], mine: [], archived: [] };
  for (const entry of [...entries].sort(byCreatedDesc)) {
    if (entry.sender === 'me') parts.mine.push(entry);
    else if (capsuleIsArchived(entry, nowMs)) parts.archived.push(entry);
    else parts.incoming.push(entry);
  }
  return parts;
}

export interface CapsuleArchiveGroup {
  key: string;
  /** 如 “2026年11月”。 */
  label: string;
  items: CapsuleEntry[];
}

/** 年轮册按寄出月份分组：组与组内皆时间倒序。 */
export function capsuleArchiveGroups(archived: CapsuleEntry[]): CapsuleArchiveGroup[] {
  const groups = new Map<string, CapsuleArchiveGroup>();
  for (const entry of [...archived].sort(byCreatedDesc)) {
    const date = new Date(entry.createdAt);
    const key = Number.isNaN(date.getTime())
      ? 'unknown'
      : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    const label = Number.isNaN(date.getTime())
      ? '更早'
      : `${date.getFullYear()}年${date.getMonth() + 1}月`;
    const group = groups.get(key) ?? { key, label, items: [] };
    group.items.push(entry);
    groups.set(key, group);
  }
  return [...groups.values()];
}
