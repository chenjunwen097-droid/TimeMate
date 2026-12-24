/**
 * Darkroom flow skeleton (issue #24, T3): step order, panel heights and
 * the red-pen circle pick. Pure TypeScript so the sheet, tests and any
 * future host share one source of truth.
 *
 * Steps: pick a source -> (common memories only) circle one -> flashlight
 * preview -> hang on the rope -> flip the back and write a note.
 * Ritual steps (canister / brightness / safelight / exposure / develop)
 * slot in before "hang" in T4 (#25); the single-photo upload chain is
 * unchanged.
 */

export type DarkroomFlowStep = 'source' | 'circle' | 'preview' | 'hang' | 'note';

/** Where the photo comes from; camera shots upload like album picks. */
export type DarkroomSourceKind = 'camera' | 'upload' | 'memory';

const STEP_ORDER: readonly DarkroomFlowStep[] = [
  'source',
  'circle',
  'preview',
  'hang',
  'note',
];

export function nextDarkroomStep(step: DarkroomFlowStep): DarkroomFlowStep | null {
  const index = STEP_ORDER.indexOf(step);
  if (index < 0 || index >= STEP_ORDER.length - 1) return null;
  return STEP_ORDER[index + 1];
}

/**
 * Only common memories get the circle step: an album pick or a fresh
 * shot is already the photo the user wants, circling it again would be
 * busywork (Williams, 2026-12-24).
 */
export function darkroomStepAfterSource(kind: DarkroomSourceKind): DarkroomFlowStep {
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
 * (padding 10, gap 10, equal flex cells, strip height 132).
 */
export function circleStripCenters(stripWidth: number, count: number): CirclePoint[] {
  if (stripWidth <= 0 || count <= 0) return [];
  const padding = 10;
  const gap = 10;
  const cellWidth = (stripWidth - padding * 2 - gap * (count - 1)) / count;
  return Array.from({ length: count }, (_, index) => ({
    x: padding + cellWidth * (index + 0.5) + gap * index,
    y: 66,
  }));
}
