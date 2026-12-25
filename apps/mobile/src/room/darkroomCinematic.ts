/**
 * Darkroom cinematic relay (round 1+): the print flow should read as
 * one continuous take inside the room — countertop tray, safelight,
 * rope wall — not as cards swapping inside a sheet.
 *
 * Techniques extracted (REA-style, logic only, no copied composition):
 * - Douyin electronic-negative ritual: object-led relay (envelope ->
 *   film strip -> viewer -> tray reveal -> tongs hang -> flip back);
 *   each step hands the same physical photo to the next object, light
 *   is the transition, reveal is gradual, hang settles with weight.
 * - GitHub immersive-room projects (R3F camera rigs): one normalized
 *   progress drives camera/light/material together; exponential damp
 *   instead of snap; push-in = importance, pull-back = resolution.
 *
 * Pure functions so sheet, room layer and tests share one timeline.
 */
import type { DarkroomFlowStep } from './darkroomFlow';

export type CinematicFocus = 'countertop' | 'filmstrip' | 'negative' | 'tray' | 'wall' | 'paperback';

export interface CinematicStage {
  focus: CinematicFocus;
  /** Stage enter duration; long enough to read as a camera move. */
  enterMs: number;
  /** Backdrop dim over the room while this stage plays (0..1). */
  roomDim: number;
  /** Safelight warmth 0..1 (1 = full amber-red). */
  safelightWarmth: number;
}

export const CINEMATIC_STAGE: Record<string, CinematicStage> = {
  source: { focus: 'countertop', enterMs: 520, roomDim: 0.18, safelightWarmth: 0.25 },
  circle: { focus: 'filmstrip', enterMs: 560, roomDim: 0.22, safelightWarmth: 0.3 },
  preview: { focus: 'negative', enterMs: 620, roomDim: 0.34, safelightWarmth: 0.45 },
  develop: { focus: 'tray', enterMs: 760, roomDim: 0.48, safelightWarmth: 1 },
  hang: { focus: 'wall', enterMs: 820, roomDim: 0.3, safelightWarmth: 0.55 },
  note: { focus: 'paperback', enterMs: 560, roomDim: 0.24, safelightWarmth: 0.35 },
};

export function cinematicStageForStep(step: DarkroomFlowStep): CinematicStage {
  return CINEMATIC_STAGE[step] ?? CINEMATIC_STAGE.source;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Smoothstep: slow-fast-slow, the filmic default. */
export const smoothstep = (v: number) => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};

/** Stage enter relay: rises from the countertop, dim to lit, settles exact. */
const FOCUS_CAMERA: Record<string, { x: number; y: number; scale: number; origin: string }> = {
  countertop: { x: 0, y: 18, scale: 0.965, origin: '50% 78%' },
  filmstrip: { x: 26, y: 8, scale: 0.97, origin: '30% 55%' },
  negative: { x: 0, y: 10, scale: 0.95, origin: '50% 45%' },
  tray: { x: 0, y: 22, scale: 0.95, origin: '50% 72%' },
  wall: { x: 0, y: -26, scale: 0.97, origin: '50% 18%' },
  paperback: { x: -18, y: 6, scale: 0.975, origin: '50% 40%' },
};
export function focusCamera(step: DarkroomFlowStep) {
  return FOCUS_CAMERA[cinematicStageForStep(step).focus] ?? FOCUS_CAMERA.countertop;
}
export function stageEnterTransform(progress: number, step: DarkroomFlowStep) {
  const t = smoothstep(progress);
  const cam = focusCamera(step);
  return {
    opacity: 0.08 + 0.92 * t,
    translateX: cam.x * (1 - t),
    translateY: cam.y * (1 - t),
    scale: cam.scale + (1 - cam.scale) * t,
  };
}

/** Safelight breathing decay: continuous, no reset jump (round 1 fix). */
export function safelightDecayOpacity(phase: number): number {
  const t = clamp01(phase);
  return 0.2 - 0.1 * smoothstep(t);
}

/** Grain is strongest while the image is still surfacing. */
export function developGrainOpacity(reveal: number): number {
  return 0.34 - 0.26 * smoothstep(reveal);
}

export function developVignetteOpacity(reveal: number): number {
  return 0.42 - 0.3 * smoothstep(reveal);
}

/** Round 2: room dims toward the stage focus, never snaps. */
export function roomDimForStep(step: DarkroomFlowStep): number {
  return cinematicStageForStep(step).roomDim;
}
export function dampValue(current: number, target: number, lambda = 4, dt = 1 / 60): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/** Round 3: deterministic dust motes drifting in the safelight beam. */
export function dustMotes(count = 18): { x: number; y: number; r: number; phase: number }[] {
  return Array.from({ length: count }, (_, i) => ({
    x: ((i * 37) % 100) / 100, y: ((i * 53) % 100) / 100,
    r: 1 + ((i * 7) % 3), phase: (i % 8) / 8,
  }));
}
export function dustOpacity(phase: number, warmth: number): number {
  return warmth * (0.12 + 0.2 * Math.abs(Math.sin(phase * Math.PI)));
}

/** Round 4: exposure surfaces highlights first, shadows last. */
export function developExposure(reveal: number): { warmOverlay: number; blur: number; contrast: number } {
  const t = smoothstep(reveal);
  return { warmOverlay: 0.38 * (1 - t), blur: Math.round(14 * (1 - t) * (1 - t)), contrast: 0.72 + 0.28 * t };
}

/** Round 5: hung photo sways with damped weight, settles to rest. */
export function hangSway(progress: number): { rotate: number; translateY: number; scale: number } {
  const t = clamp01(progress);
  const decay = Math.exp(-3.2 * t);
  return {
    rotate: -5 + 6.5 * smoothstep(t) + 2.4 * decay * Math.sin(t * Math.PI * 3),
    translateY: 120 * (1 - smoothstep(t)),
    scale: 0.92 + 0.08 * smoothstep(t),
  };
}

/** Round 6: lighting the negative dims the room around the beam. */
export function previewAmbientDim(aperture: number): number {
  return 0.34 + 0.3 * smoothstep(aperture);
}

/** Round 7: filmstrip frames cascade in like a pulled strip. */
export function filmstripStaggerMs(index: number): number {
  return Math.min(index, 8) * 55;
}
export function filmstripEnter(progress: number, index: number): { opacity: number; translateX: number } {
  const local = clamp01(progress * 1.6 - index * 0.09);
  const t = smoothstep(local);
  return { opacity: t, translateX: 26 * (1 - t) };
}

/** Round 8: flipping the paper back casts a moving soft shadow. */
export function noteFlipShadow(progress: number): { opacity: number; scaleX: number } {
  const t = clamp01(progress);
  return { opacity: 0.32 * Math.sin(t * Math.PI), scaleX: 0.82 + 0.18 * Math.abs(Math.cos(t * Math.PI)) };
}

/** Round 9: safelight warmth decays toward warm light after develop. */
export function safelightWarmthForStep(step: DarkroomFlowStep): number {
  return cinematicStageForStep(step).safelightWarmth;
}
export function warmthColor(warmth: number): string {
  const w = clamp01(warmth);
  const r = Math.round(255 - 59 * w), g = Math.round(190 - 116 * w), b = Math.round(110 - 68 * w);
  return `rgba(${r}, ${g}, ${b}, 1)`;
}

/** Round 10: one timing scale; reduced motion shortens, never cuts. */
export function cinematicEnterMs(step: DarkroomFlowStep, reducedMotion = false): number {
  const base = cinematicStageForStep(step).enterMs;
  return reducedMotion ? Math.round(base * 0.45) : base;
}
export const CINEMATIC_ROUNDS = 20;

/** Round 11: old stage exits under a light wash before the next enters. */
export const CROSSFADE_EXIT_MS = 190;
export function crossfadeExitTransform(progress: number) {
  const t = smoothstep(progress);
  return { opacity: 1 - 0.92 * t, translateY: 10 * t, scale: 1 - 0.02 * t };
}
export function transitionWashOpacity(progress: number): number {
  return 0.2 * Math.sin(clamp01(progress) * Math.PI);
}

/** Round 12: one shared-value timeline for dim + warmth (no step snaps). */
export const DIM_TRANSITION_MS = 680;
export const WARMTH_TRANSITION_MS = 760;
export const WARM_LIGHT_COLOR = 'rgba(255, 190, 110, 1)';
export const SAFELIGHT_COLOR = 'rgba(196, 74, 42, 1)';
export function previewDimTarget(lit: boolean): number { return lit ? 0.3 : 0; }

/** Round 14: reduced motion shortens travel, keeps light continuity. */
export function crossfadeExitMs(reducedMotion = false): number {
  return reducedMotion ? 70 : CROSSFADE_EXIT_MS;
}
export function filmstripDelayMs(index: number, reducedMotion = false): number {
  return reducedMotion ? 0 : filmstripStaggerMs(index);
}

/** Round 15: deterministic fine grain (hash scatter, no Math.random). */
export function grainDots(count = 110): { x: number; y: number; r: number; a: number }[] {
  return Array.from({ length: count }, (_, i) => {
    const h1 = Math.abs(Math.sin(i * 127.1) * 43758.5453) % 1;
    const h2 = Math.abs(Math.sin(i * 311.7) * 12543.123) % 1;
    return { x: h1 * 100, y: h2 * 100, r: 0.35 + (i % 3) * 0.22, a: 0.25 + (i % 5) * 0.13 };
  });
}
export const VIGNETTE_STOPS = [
  { offset: '55%', opacity: 0 },
  { offset: '82%', opacity: 0.38 },
  { offset: '100%', opacity: 0.82 },
] as const;

/** Round 16: dust drifts on slow air currents, wraps without popping. */
export function dustDrift(phase: number, clock: number): { dx: number; dy: number; opacity: number } {
  const t = (phase + clock) % 1;
  return {
    dx: 7 * Math.sin(t * Math.PI * 2),
    dy: -11 * t + 5.5,
    opacity: Math.sin(t * Math.PI),
  };
}

/** Round 18: hang swings from the clip pivot; shadow tracks the sway. */
export const HANG_PIVOT_ORIGIN = '50% 0%';
export function hangShadow(progress: number): { opacity: number; scaleX: number; translateX: number } {
  const sway = hangSway(progress);
  return {
    opacity: 0.16 + 0.14 * smoothstep(progress),
    scaleX: 0.82 + 0.18 * smoothstep(progress),
    translateX: -sway.rotate * 2.2,
  };
}

/** Round 19: two-face flip; front 0->180, back 180->360, one progress. */
export function noteFlipFaces(progress: number): { frontDeg: number; backDeg: number } {
  const t = smoothstep(progress);
  return { frontDeg: 180 * t, backDeg: 180 + 180 * t };
}

/** Round 20: the same photo rides the light wash between stages. */
export function sharedPhotoRelay(progress: number): { opacity: number; scale: number; translateY: number } {
  const t = clamp01(progress);
  const bell = Math.sin(t * Math.PI);
  return { opacity: bell, scale: 0.82 + 0.3 * bell, translateY: -26 * bell };
}
