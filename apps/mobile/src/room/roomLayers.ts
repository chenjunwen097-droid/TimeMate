/**
 * Single stacking order for the immersive room. Every absolutely
 * positioned room surface takes its zIndex from here instead of relying
 * on JSX order, so a new pill/toast cannot silently cover another.
 * Sheets are native Modals and always sit above this stack.
 */
export const ROOM_LAYERS = {
  scene: 0,
  loading: 10,
  banner: 15,
  hud: 20,
  dock: 20,
  error: 25,
  toast: 30,
} as const;
