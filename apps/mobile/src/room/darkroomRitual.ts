import * as SecureStore from 'expo-secure-store';
import type { DarkroomFlowStep } from './darkroomFlow';
import type { RoomAtmosphere } from '../contracts/api';

/**
 * Darkroom ritual steps (issue #25, T4): canister, brightness choice,
 * safelight + curtain, exposure beam, tray develop, one rinse step,
 * plus the quick-print short line. Pure decisions live here so the
 * sheet only renders them; copy stays human throughout.
 */

export type DarkroomMode = 'ritual' | 'quick';
export type BrightnessChoice = 'brighter' | 'normal' | 'darker';

export interface DarkroomPrefs {
  /** Last mode used; quick print is remembered, not re-asked. */
  mode: DarkroomMode;
  /** Safelight switch: on by default, remembered when turned off. */
  safetyLightOn: boolean;
  brightness: BrightnessChoice;
}

export const DEFAULT_DARKROOM_PREFS: DarkroomPrefs = {
  mode: 'ritual',
  safetyLightOn: true,
  brightness: 'normal',
};

export const DARKROOM_PREFS_KEY = 'timemate.darkroom.prefs';

export const BRIGHTNESS_CHOICES: readonly { id: BrightnessChoice; label: string }[] = [
  { id: 'brighter', label: '亮一点' },
  { id: 'normal', label: '正好' },
  { id: 'darker', label: '暗一点' },
];

/** Real exposure factor baked into the printed copy (normal = untouched). */
export function brightnessFactor(choice: BrightnessChoice): number {
  switch (choice) {
    case 'brighter':
      return 1.18;
    case 'darker':
      return 0.82;
    default:
      return 1;
  }
}

/** Only off-normal choices need a baked copy; normal keeps the original chain. */
export function brightnessNeedsBake(choice: BrightnessChoice): boolean {
  return choice !== 'normal';
}

/**
 * Animation durations (the animation itself, not user dwell time).
 * Ritual total lands in the 18-22s budget once the T3 steps around it
 * are counted; quick print stays a short line.
 */
export const RITUAL_DURATIONS_MS = {
  canister: 3000,
  brightness: 400,
  curtain: 1200,
  safelight: 800,
  exposure: 1000,
  develop: 6000,
  rinse: 2000,
  quickDevelop: 1500,
} as const;

/** T3 steps around the ritual: panel, source, circle, preview, hang, note, exit. */
const SKELETON_ANIMATION_MS = 450 + 400 + 500 + 600 + 1800 + 600 + 1000;

export function ritualAnimationTotalMs(): number {
  const ritual =
    RITUAL_DURATIONS_MS.canister +
    RITUAL_DURATIONS_MS.brightness +
    RITUAL_DURATIONS_MS.curtain +
    RITUAL_DURATIONS_MS.safelight +
    RITUAL_DURATIONS_MS.exposure +
    RITUAL_DURATIONS_MS.develop +
    RITUAL_DURATIONS_MS.rinse;
  // Canister roll-in/out rides inside its 3s hold window budget line.
  return SKELETON_ANIMATION_MS + ritual - 1750;
}

export function quickAnimationTotalMs(): number {
  // Panel + source + develop-a-moment + hang + note + exit.
  return 450 + 400 + RITUAL_DURATIONS_MS.quickDevelop + 1800 + 600 + 1000;
}

/**
 * Skip = accelerate the current relay animation to its end (200ms),
 * never cut it. Already-short animations just finish at their pace.
 */
export function skipAccelerationMs(remainingMs: number): number {
  if (remainingMs <= 0) return 0;
  return Math.min(200, remainingMs);
}

/**
 * Dragging the tray back and forth speeds the develop up: every
 * 100px of travel adds about a tenth of the remaining reveal.
 */
export function developProgressAfterDrag(progress: number, dragPx: number): number {
  if (dragPx <= 0) return Math.min(1, Math.max(0, progress));
  const boosted = progress + (dragPx / 1000) * (1 - progress);
  return Math.min(1, Math.max(0, boosted));
}

/** Bright-window atmospheres pull the curtain; night goes straight in. */
export function curtainNeededForAtmosphere(atmosphere: RoomAtmosphere): boolean {
  return (
    atmosphere === 'morning_glow' ||
    atmosphere === 'sunny_afternoon' ||
    atmosphere === 'sunset_blush'
  );
}

export interface RitualLightState {
  /** Warm amber-red safelight (panel overlay + countertop nightlight). */
  safetyLightOn: boolean;
  /** Safelight switched off: plain warm light carries the same steps. */
  warmLight: boolean;
  /** Curtain pulled for the ritual; restored on hang/exit. */
  curtainClosed: boolean;
}

export const RITUAL_LIGHT_OFF: RitualLightState = {
  safetyLightOn: false,
  warmLight: false,
  curtainClosed: false,
};

const SAFELIGHT_STEPS: readonly DarkroomFlowStep[] = ['exposure', 'develop', 'rinse'];
const CURTAIN_STEPS: readonly DarkroomFlowStep[] = [
  'canister',
  'brightness',
  'exposure',
  'develop',
  'rinse',
];

/**
 * Light choreography per step. The curtain closes when the ritual
 * starts and opens again at hang (photo on the rope, room restored);
 * the safelight only covers exposure through rinse. Quick print
 * skips the whole light show.
 */
export function ritualLightForStep(
  step: DarkroomFlowStep,
  mode: DarkroomMode,
  safetyLightEnabled: boolean,
): RitualLightState {
  if (mode !== 'ritual') return RITUAL_LIGHT_OFF;
  const inSafelight = SAFELIGHT_STEPS.includes(step);
  return {
    safetyLightOn: inSafelight && safetyLightEnabled,
    warmLight: inSafelight && !safetyLightEnabled,
    curtainClosed: CURTAIN_STEPS.includes(step),
  };
}

export function parseDarkroomPrefs(raw: string | null): DarkroomPrefs {
  if (!raw) return { ...DEFAULT_DARKROOM_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<DarkroomPrefs>;
    return {
      mode: parsed.mode === 'quick' || parsed.mode === 'ritual' ? parsed.mode : 'ritual',
      safetyLightOn:
        typeof parsed.safetyLightOn === 'boolean'
          ? parsed.safetyLightOn
          : DEFAULT_DARKROOM_PREFS.safetyLightOn,
      brightness:
        parsed.brightness === 'brighter' ||
        parsed.brightness === 'normal' ||
        parsed.brightness === 'darker'
          ? parsed.brightness
          : 'normal',
    };
  } catch {
    return { ...DEFAULT_DARKROOM_PREFS };
  }
}

export function serializeDarkroomPrefs(prefs: DarkroomPrefs): string {
  return JSON.stringify(prefs);
}

/** Minimal store surface so tests can inject a fake; defaults to SecureStore. */
export interface DarkroomPrefsStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
}

const secureStore: DarkroomPrefsStore = {
  getItemAsync: (key) => SecureStore.getItemAsync(key),
  setItemAsync: (key, value) => SecureStore.setItemAsync(key, value),
};

export async function loadDarkroomPrefs(
  store: DarkroomPrefsStore = secureStore,
): Promise<DarkroomPrefs> {
  try {
    return parseDarkroomPrefs(await store.getItemAsync(DARKROOM_PREFS_KEY));
  } catch {
    return { ...DEFAULT_DARKROOM_PREFS };
  }
}

/** Returns false when the choice could not be remembered (never throws). */
export async function saveDarkroomPrefs(
  prefs: DarkroomPrefs,
  store: DarkroomPrefsStore = secureStore,
): Promise<boolean> {
  try {
    await store.setItemAsync(DARKROOM_PREFS_KEY, serializeDarkroomPrefs(prefs));
    return true;
  } catch {
    return false;
  }
}
