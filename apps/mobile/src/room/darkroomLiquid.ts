/**
 * Developing-tray liquid look (PR #32 feedback): the surface read as an
 * opaque brown slab — no translucency, no flow. Pure parameters live here
 * so tests can guard them; RoomScene3DDom builds the animated material
 * (vertex ripple + moving normal perturbation + meniscus edge) from these.
 */
import type { DarkroomFlowStep } from './darkroomFlow';

export type TrayLiquidMode = 'developer' | 'rinse';

export interface TrayLiquidLook {
  /** Pale amber for developer, near-clear for rinse water. */
  colorHex: string;
  /** Translucent: tray ribs / paper outline show through. */
  opacity: number;
  /** Low roughness so the safelight/practical throws a moving highlight. */
  roughness: number;
  emissiveHex: string;
  emissiveIntensity: number;
}

export const TRAY_LIQUID_MODES: Record<TrayLiquidMode, TrayLiquidLook> = {
  developer: {
    colorHex: '#B97A3C',
    opacity: 0.62,
    roughness: 0.06,
    emissiveHex: '#4A2408',
    emissiveIntensity: 0.22,
  },
  rinse: {
    colorHex: '#C9D4CF',
    opacity: 0.38,
    roughness: 0.05,
    emissiveHex: '#1E2A26',
    emissiveIntensity: 0.12,
  },
};

/** Rinse step is clear water; every other step shows developer. */
export function liquidModeForStep(step: DarkroomFlowStep): TrayLiquidMode {
  return step === 'rinse' ? 'rinse' : 'developer';
}

/**
 * Surface agitation 0..1: full while the tray is rocked during develop,
 * slightly calmer in the rinse, a faint idle shimmer otherwise so the
 * surface never reads as a solid slab.
 */
export function liquidAgitationForStep(step: DarkroomFlowStep): number {
  if (step === 'develop') return 1;
  if (step === 'rinse') return 0.85;
  return 0.18;
}

/** Vertex ripple height in metres; idle micro-motion, rocked tray ~2.2mm. */
export function rippleAmplitude(agitation: number): number {
  const a = Math.min(1, Math.max(0, agitation));
  return 0.00035 + a * 0.00185;
}

/** Ripple phase speed multiplier; flow visibly quickens while rocking. */
export function rippleSpeed(agitation: number): number {
  const a = Math.min(1, Math.max(0, agitation));
  return 0.7 + a * 1.9;
}
