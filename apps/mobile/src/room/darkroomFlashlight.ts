/**
 * Darkroom flashlight aperture preview (T2, #21).
 *
 * Pressing and dragging on the negative lights a large aperture: the
 * positive photo shows inside the circle, the negative stays outside,
 * and the edge feathers out through a warm halo. Releasing extinguishes
 * it back to the negative. Geometry follows the approved prototype:
 * outer radius 240, solid positive to 58% of it, feathered to 78%.
 *
 * Rendering is layered circular clips (no new dependency): each layer
 * is a circle of positive photo at a partial opacity, and the stacked
 * alpha tracks the smooth falloff curve below.
 */

/** Outer aperture radius in dp, halo included (prototype value). */
export const FLASHLIGHT_RADIUS = 240;

/** Fraction of the radius that is fully positive. */
export const FLASHLIGHT_CORE_RATIO = 0.58;

/** Fraction of the radius where the positive has fully feathered out. */
export const FLASHLIGHT_FEATHER_RATIO = 0.78;

/**
 * Positive-layer alpha at a distance from the aperture center:
 * 1 inside the core, 0 at/after the feather edge, smoothstep between
 * so there is no hard circular edge.
 */
export function flashlightAlphaAt(distance: number): number {
  'worklet';
  const core = FLASHLIGHT_RADIUS * FLASHLIGHT_CORE_RATIO;
  const feather = FLASHLIGHT_RADIUS * FLASHLIGHT_FEATHER_RATIO;
  if (distance <= core) return 1;
  if (distance >= feather) return 0;
  const t = (distance - core) / (feather - core);
  return 1 - t * t * (3 - 2 * t);
}

export interface FlashlightLayer {
  /** Clip circle radius in dp. */
  radius: number;
  /** Opacity of this layer alone; layers stack outermost-first. */
  opacity: number;
}

/**
 * Circular clip layers, outermost first. Each layer's own opacity is
 * derived so the stacked alpha at its radius matches
 * flashlightAlphaAt(radius); the innermost layer is the opaque core.
 */
export function flashlightLayers(): FlashlightLayer[] {
  const steps = 5;
  const layers: FlashlightLayer[] = [];
  let remaining = 1;
  for (let i = 0; i < steps; i += 1) {
    const ratio =
      FLASHLIGHT_FEATHER_RATIO -
      ((FLASHLIGHT_FEATHER_RATIO - FLASHLIGHT_CORE_RATIO) * i) / (steps - 1);
    const radius = FLASHLIGHT_RADIUS * ratio;
    const target = flashlightAlphaAt(radius);
    // Alpha this layer must add so 1 - remaining * (1 - opacity) = target.
    const opacity =
      i === steps - 1 ? 1 : Math.min(1, Math.max(0, 1 - (1 - target) / remaining));
    layers.push({ radius, opacity });
    remaining *= 1 - opacity;
  }
  return layers;
}

/** Keeps the aperture center inside the film frame while dragging. */
export function clampFlashlightCenter(
  x: number,
  y: number,
  frameWidth: number,
  frameHeight: number,
): { x: number; y: number } {
  'worklet';
  return {
    x: Math.max(0, Math.min(frameWidth, x)),
    y: Math.max(0, Math.min(frameHeight, y)),
  };
}

/**
 * Warm halo gradient stops (inner to outer) per theme. The film frame
 * itself stays dark in both themes; light mode uses a deeper amber so
 * the halo still reads against the pale sheet around the frame.
 */
export interface FlashlightHaloStop {
  color: string;
  opacity: number;
}

export function flashlightHaloColors(mode: 'dark' | 'light'): FlashlightHaloStop[] {
  return mode === 'dark'
    ? [
        { color: 'rgb(255, 214, 150)', opacity: 0.5 },
        { color: 'rgb(255, 180, 90)', opacity: 0.2 },
        { color: 'rgb(255, 180, 90)', opacity: 0 },
      ]
    : [
        { color: 'rgb(255, 196, 116)', opacity: 0.42 },
        { color: 'rgb(255, 166, 72)', opacity: 0.16 },
        { color: 'rgb(255, 166, 72)', opacity: 0 },
      ];
}
