/**
 * 纵深海景布局纯函数（capsule-sea-v6 票03+04）。
 * 胶囊在层内按 id 哈希确定性伪随机布局：同 id 位置/相位稳定，
 * 渲染间不跳位、测试可复现。槽位网格保证不重叠成一团，哈希只做槽内抖动。
 */
import { bottleHeightForDuration, type CapsuleLayer } from './capsuleSea';

export type SeaLayer = Exclude<CapsuleLayer, 'mine'>;

/** FNV-1a 32 位哈希：稳定、与平台无关。 */
export function hashCapsuleId(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** 由哈希派生 [0,1) 的第 n 个伪随机数（不同盐互不相关）。 */
function hashUnit(hash: number, salt: number): number {
  let value = (hash ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  value = Math.imul(value ^ (value >>> 15), 0x85ebca6b);
  value = (value ^ (value >>> 13)) >>> 0;
  return value / 0x100000000;
}

export interface CapsuleSpot {
  id: string;
  /** 层内横向位置 0..1（胶囊中心）。 */
  x: number;
  /** 层内纵向位置 0..1（胶囊中心）。 */
  y: number;
  /** 浮动相位 0..1，错开避免齐步。 */
  phase: number;
}

/**
 * 层内布局：按数量分槽位网格（列数随数量），槽内以 id 哈希抖动。
 * x/y 留边（0.08~0.92 / 0.18~0.82 量级），胶囊不贴层缘。
 */
export function layoutCapsuleLayer(ids: string[]): CapsuleSpot[] {
  const count = ids.length;
  if (count === 0) return [];
  const cols = count <= 2 ? count : count <= 4 ? 2 : count <= 8 ? 4 : 6;
  const rows = Math.ceil(count / cols);
  return ids.map((id, index) => {
    const hash = hashCapsuleId(id);
    const col = index % cols;
    const row = Math.floor(index / cols);
    // 最后一行不满时居中，避免左偏一排。
    const inLastRow = row === rows - 1;
    const lastRowCount = count - (rows - 1) * cols;
    const colOffset = inLastRow ? (cols - lastRowCount) / 2 : 0;
    const slotX = (col + colOffset + 0.5) / cols;
    const slotY = (row + 0.5) / rows;
    const jitterX = (hashUnit(hash, 1) - 0.5) * (0.55 / cols);
    const jitterY = (hashUnit(hash, 2) - 0.5) * (0.5 / rows);
    return {
      id,
      x: Math.min(0.93, Math.max(0.07, slotX + jitterX)),
      y: Math.min(0.85, Math.max(0.15, slotY + jitterY)),
      phase: hashUnit(hash, 3),
    };
  });
}

/**
 * 三层层高：对齐方向A底图分区（海面波光带约上29%、
 * 水下中层约35%、沙底约下36%）。矮屏同比例压缩，内部不滚动。
 */
export function seaLayerHeights(totalHeight: number): Record<SeaLayer, number> {
  const total = Math.max(0, totalHeight);
  const surface = total * 0.29;
  const shallows = total * 0.35;
  return { surface, shallows, seabed: total - surface - shallows };
}

export interface CapsuleFloatParams {
  amplitudePx: number;
  tiltDeg: number;
  periodMs: number;
  enabled: boolean;
}

/**
 * 浮动倾斜（规格 §4）：海面 ±4px/±2.5°/约4s，浅滩 ±2px/±1°/约6s，海底静止。
 * 性能降级：胶囊总数 >20 关浅滩浮动，只保留海面动态。
 */
export function capsuleFloatParams(layer: CapsuleLayer, totalCount: number): CapsuleFloatParams {
  switch (layer) {
    case 'surface':
      return { amplitudePx: 4, tiltDeg: 2.5, periodMs: 4000, enabled: true };
    case 'shallows':
      return {
        amplitudePx: 2,
        tiltDeg: 1,
        periodMs: 6000,
        enabled: totalCount <= 20,
      };
    default:
      return { amplitudePx: 0, tiltDeg: 0, periodMs: 0, enabled: false };
  }
}

/** 层缩放：海面 1 / 浅滩 0.85 / 海底 0.7（深度即大小）。 */
export const CAPSULE_LAYER_SCALE: Record<CapsuleLayer, number> = {
  surface: 1,
  shallows: 0.85,
  seabed: 0.7,
  mine: 1,
};

/**
 * 胶囊资产显示尺寸 = 时长编码（28/36/44）× 资产放大系数 × 层缩放。
 * 资产为方形透明底、胶囊居中留白，1.9 倍后海面约 53/68/84dp。
 */
export function capsuleAssetSizeFor(durationSeconds: number, layer: CapsuleLayer): number {
  return Math.round(bottleHeightForDuration(durationSeconds) * 1.9 * CAPSULE_LAYER_SCALE[layer]);
}

/**
 * 百分比安全区（Gemini 采纳批）：胶囊 y 以全屏海景容器百分比锁定各层
 * 安全带——海面锁定波光带（防飘出水面线/进标题区），海底不压底部
 * 封存钮。底图 cover 全屏时波光带约在容器 30%–42%（深浅底图实测分区
 * 上 29% 为海面带，全屏后标题区叠加在其上，胶囊取带内下部）。
 */
export const SEA_SAFE_BOUNDS: Record<SeaLayer, { yMin: number; yMax: number }> = {
  surface: { yMin: 0.27, yMax: 0.35 },
  shallows: { yMin: 0.48, yMax: 0.66 },
  seabed: { yMin: 0.75, yMax: 0.85 },
};

/**
 * 全景布局：层内槽位布局（x/相位同 layoutCapsuleLayer）映射到
 * 海景容器百分比安全带，y 为容器相对位置（0..1）。
 */
export function layoutCapsuleSceneLayer(layer: SeaLayer, ids: string[]): CapsuleSpot[] {
  const { yMin, yMax } = SEA_SAFE_BOUNDS[layer];
  return layoutCapsuleLayer(ids).map((spot) => ({
    ...spot,
    y: yMin + spot.y * (yMax - yMin),
  }));
}
