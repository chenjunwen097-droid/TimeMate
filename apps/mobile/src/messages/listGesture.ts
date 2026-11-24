export type ListGestureAction = 'open_keyboard' | 'dismiss_all' | 'none';

export interface ListGestureMoveInput {
  wasAtBottom: boolean;
  dx: number;
  dy: number;
  hasOpenInput: boolean;
  keyboardAlreadyOpen?: boolean;
}

export interface ListGestureEndInput {
  moved: boolean;
  isHorizontal: boolean;
  alreadyTriggered: boolean;
  hasOpenInput: boolean;
}

const BOTTOM_SWIPE_UP_OPEN_THRESHOLD = -28;
const DISMISS_SWIPE_THRESHOLD = 14;

export function isHorizontalListGesture(dx: number, dy: number): boolean {
  return Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.4;
}

export function resolveListGestureMove({
  wasAtBottom,
  dx,
  dy,
  hasOpenInput,
  keyboardAlreadyOpen = false,
}: ListGestureMoveInput): ListGestureAction {
  if (isHorizontalListGesture(dx, dy)) {
    return 'none';
  }
  if (wasAtBottom && dy <= BOTTOM_SWIPE_UP_OPEN_THRESHOLD) {
    return keyboardAlreadyOpen ? 'none' : 'open_keyboard';
  }
  if (!hasOpenInput) {
    return 'none';
  }
  if (dy >= DISMISS_SWIPE_THRESHOLD) {
    return 'dismiss_all';
  }
  if (!wasAtBottom && dy <= -DISMISS_SWIPE_THRESHOLD) {
    return 'dismiss_all';
  }
  return 'none';
}

export function resolveListGestureEnd({
  moved,
  isHorizontal,
  alreadyTriggered,
  hasOpenInput,
}: ListGestureEndInput): ListGestureAction {
  if (alreadyTriggered || isHorizontal || moved || !hasOpenInput) {
    return 'none';
  }
  return 'dismiss_all';
}
