/**
 * Darkroom flow (issue #24 T3 skeleton + #25 T4 ritual): step order,
 * panel heights and the red-pen circle pick. Pure TypeScript so the
 * sheet, tests and any future host share one source of truth.
 *
 * Ritual: pick a source -> (common memories only) circle one ->
 * flashlight preview -> film into the canister -> choose brightness
 * -> safelight exposure -> tray develop -> one rinse step -> hang on
 * the rope -> flip the back and write a note.
 * Quick print is its own short line: pick one -> develop a moment ->
 * hang -> note. Only the ritual steps are omitted; the single-photo
 * upload chain is unchanged in both modes.
 */

import type { DarkroomMode } from './darkroomRitual';

export type DarkroomFlowStep =
  | 'source'
  | 'circle'
  | 'preview'
  | 'canister'
  | 'brightness'
  | 'exposure'
  | 'develop'
  | 'rinse'
  | 'hang'
  | 'note';

/** Where the photo comes from; camera shots upload like album picks. */
export type DarkroomSourceKind = 'camera' | 'upload' | 'memory';

const RITUAL_STEP_ORDER: readonly DarkroomFlowStep[] = [
  'source',
  'circle',
  'preview',
  'canister',
  'brightness',
  'exposure',
  'develop',
  'rinse',
  'hang',
  'note',
];

const QUICK_STEP_ORDER: readonly DarkroomFlowStep[] = ['source', 'develop', 'hang', 'note'];

export function darkroomStepOrder(mode: DarkroomMode): readonly DarkroomFlowStep[] {
  return mode === 'quick' ? QUICK_STEP_ORDER : RITUAL_STEP_ORDER;
}

export function nextDarkroomStep(
  step: DarkroomFlowStep,
  mode: DarkroomMode = 'ritual',
): DarkroomFlowStep | null {
  const order = darkroomStepOrder(mode);
  const index = order.indexOf(step);
  if (index >= 0) {
    return index >= order.length - 1 ? null : order[index + 1];
  }
  // Step not in this mode's order (mode flipped mid-flow): fall back to
  // the ritual order so the flow still advances instead of stranding
  // the user on a step whose timer already fired.
  const ritualIndex = RITUAL_STEP_ORDER.indexOf(step);
  if (ritualIndex < 0 || ritualIndex >= RITUAL_STEP_ORDER.length - 1) return null;
  return RITUAL_STEP_ORDER[ritualIndex + 1];
}

/**
 * Only common memories get the circle step: an album pick or a fresh
 * shot is already the photo the user wants, circling it again would be
 * busywork (Williams, 2026-12-24). Quick print skips circle/preview
 * too and goes straight to the develop moment.
 */
export function darkroomStepAfterSource(
  kind: DarkroomSourceKind,
  mode: DarkroomMode = 'ritual',
): DarkroomFlowStep {
  if (mode === 'quick') return 'develop';
  return kind === 'memory' ? 'circle' : 'preview';
}

/**
 * Panel height as a fraction of the screen. Half height by default so
 * the rope and countertop stay in frame; the big-picture steps (circle,
 * flashlight preview) rise to 80%, hang/note drop back so the wall is
 * visible while the photo lands.
 */
export function darkroomPanelRatio(step: DarkroomFlowStep): number {
  switch (step) {
    case 'circle':
    case 'preview':
      return 0.8;
    case 'source':
    case 'canister':
    case 'brightness':
    case 'exposure':
    case 'develop':
    case 'rinse':
    case 'hang':
    case 'note':
      return 0.58;
  }
}

export interface CirclePoint {
  x: number;
  y: number;
}

/**
 * Which memory the red-pen loop circled: the thumb whose center falls
 * inside the loop's bounding box, nearest to the loop center. A loop
 * that contains no center (tap, scribble elsewhere) picks nothing and
 * the user can draw again or skip.
 */
export function circlePickIndex(
  loop: readonly CirclePoint[],
  centers: readonly CirclePoint[],
): number | null {
  if (loop.length < 3 || centers.length === 0) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of loop) {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  // A loop needs some area; a straight line is not a circle.
  if (maxX - minX < 24 || maxY - minY < 24) return null;
  const loopCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
  let best: number | null = null;
  let bestDistance = Infinity;
  centers.forEach((center, index) => {
    if (center.x < minX || center.x > maxX || center.y < minY || center.y > maxY) return;
    const distance = Math.hypot(center.x - loopCenter.x, center.y - loopCenter.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best;
}

/**
 * Thumb centers inside the circle strip, matching its layout
 * (padding 10, gap 10, equal flex cells, thumb height 84).
 */
export function circleStripCenters(stripWidth: number, count: number): CirclePoint[] {
  if (stripWidth <= 0 || count <= 0) return [];
  const padding = 10;
  const gap = 10;
  const cellWidth = (stripWidth - padding * 2 - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, index) => ({
    x: padding + cellWidth * (index + 0.5) + gap * index,
    y: 52,
  }));
}
