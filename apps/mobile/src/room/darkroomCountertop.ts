/**
 * Photowall darkroom countertop, runtime layout (T5).
 *
 * The sideboard under the photo wall is 1.50 m (along the wall) x 0.52 m
 * deep with its top surface at y = 0.7405 in three.js Y-up coordinates
 * (x east, y up, z south; measured from `immersive-room.glb` nodes and the
 * v3 countertop survey). The amber reagent-bottle group occupied the best
 * mid-counter run; hiding it at runtime frees a ~0.47 m contiguous stretch
 * for a developing tray without re-exporting the GLB. A dark anti-slip mat
 * plus the tray placeholder cover the baked contact shadow the bottles
 * leave behind. Everything here is reversible: flip `hideAmberBottles`
 * back and the bottles return while the placeholder retires.
 *
 * The mini nightlight doubles as the safelight witness: while the darkroom
 * flow's safelight is on (T4 drives `safetyLightOn`, default off outside
 * the flow), its emissive turns warm amber-red and breathes; turning it
 * off restores the original material exactly.
 *
 * Desk film canister (`Hero_FilmCanister`): entry behaviour removed in
 * T3; since the fine-asset integration (#31) the coarse desk prop hides
 * once the rebuilt countertop canister loads (reversible). The desk
 * diary is untouched.
 *
 * Pure TypeScript (zero DOM / React Native / Three.js imports), same rule
 * as `bridgeProtocol.ts`, so the layout arithmetic is unit-testable.
 */

/** GLB node names (bridge prefix rules already map these to open_darkroom). */
export const AMBER_BOTTLES_NODE_NAME = 'LIB04_AmberBottles';
export const NIGHTLIGHT_NODE_NAME = 'Darkroom_MiniNightlight';
export const NIGHTLIGHT_BASE_NODE_NAME = 'Darkroom_NightlightBase';

export const DARKROOM_COUNTERTOP_DEFAULTS = {
  /** Hide the bottle group and show the tray placeholder. Reversible. */
  hideAmberBottles: true,
  /** Safelight witness off until the darkroom flow (T4) turns it on. */
  safetyLightOn: false,
} as const;

/** Sideboard top slab (`Darkroom_Sideboard_Top`), three.js metres. */
export const SIDEBOARD_TOP = {
  minX: -2.28,
  maxX: -1.76,
  minZ: -1.03,
  maxZ: 0.47,
  surfaceY: 0.7405,
} as const;

/**
 * Measured world footprint of `LIB04_AmberBottles_Mesh` (parent transform
 * applied to the mesh bounds). The mat must cover this rectangle so the
 * baked contact shadow under the bottles stays hidden.
 */
export const AMBER_BOTTLES_FOOTPRINT = {
  minX: -2.226,
  maxX: -1.774,
  minZ: -0.585,
  maxZ: -0.375,
} as const;

/**
 * Runtime placeholder: dark anti-slip mat + simple developing tray
 * (base, four rim walls, liquid inset) built from boxes in the scene.
 * The detailed tray asset replaces this in T5b/#23. Node names keep the
 * `Darkroom_` prefix so taps resolve to open_darkroom at the photowall.
 */
export const DEVELOPING_TRAY_PLACEHOLDER = {
  matNodeName: 'Darkroom_DevelopingTrayMat',
  trayNodeName: 'Darkroom_DevelopingTrayPlaceholder',
  liquidNodeName: 'Darkroom_DevelopingTrayLiquid',
  /** Mat: near full counter depth so it covers the bottle shadow. */
  matCenterX: -2.02,
  matCenterZ: -0.54,
  matDepthX: 0.5,
  matLengthZ: 0.44,
  matThickness: 0.006,
  /** Tray outer size ~0.36 x 0.28 m, centred on the freed run. */
  centerX: -2.0,
  centerZ: -0.52,
  depthX: 0.28,
  lengthZ: 0.36,
  baseThickness: 0.008,
  wallHeight: 0.035,
  wallThickness: 0.012,
  /** Tray bottom rests on top of the mat. */
  baseY: SIDEBOARD_TOP.surfaceY + 0.006,
} as const;

/** Warm amber-red safelight (never pure red, never full-screen). */
export const SAFETY_LIGHT = {
  emissiveHex: '#FF4A1C',
  /** Point-light tint over the countertop, same family, slightly deeper. */
  lightHex: '#FF3D14',
  breathPeriodSec: 4,
  minIntensity: 0.55,
  maxIntensity: 1.25,
} as const;

/** Breathing emissive intensity for the safelight witness. */
export function safetyLightBreathIntensity(elapsedSec: number): number {
  const { breathPeriodSec, minIntensity, maxIntensity } = SAFETY_LIGHT;
  const phase = (elapsedSec / breathPeriodSec) * Math.PI * 2;
  const mid = (minIntensity + maxIntensity) / 2;
  const amp = (maxIntensity - minIntensity) / 2;
  return mid - amp * Math.cos(phase);
}

export interface CountertopLayout {
  amberBottlesVisible: boolean;
  trayPlaceholderVisible: boolean;
}

/** Bottles and placeholder are mutually exclusive so they never overlap. */
export function resolveCountertopLayout(hideAmberBottles: boolean): CountertopLayout {
  return {
    amberBottlesVisible: !hideAmberBottles,
    trayPlaceholderVisible: hideAmberBottles,
  };
}

export interface AssetIntegrationLayout {
  amberBottlesVisible: boolean;
  trayMatVisible: boolean;
  trayPlaceholderVisible: boolean;
  fineTrayVisible: boolean;
  oldCameraVisible: boolean;
  fineCameraVisible: boolean;
  deskCanisterVisible: boolean;
}

/**
 * Fine-asset swap (#31): the detailed tray replaces the geometry
 * placeholder only once it has actually loaded (a failed load keeps the
 * placeholder, never an empty counter). Restoring the bottles retires
 * both trays so nothing overlaps them. The camera swap is independent of
 * the bottle zone and likewise waits for the fine camera to load.
 */
export function resolveAssetIntegrationLayout(input: {
  hideAmberBottles: boolean;
  fineTrayLoaded: boolean;
  fineCameraLoaded: boolean;
  fineCanisterLoaded: boolean;
}): AssetIntegrationLayout {
  return {
    amberBottlesVisible: !input.hideAmberBottles,
    trayMatVisible: input.hideAmberBottles,
    trayPlaceholderVisible: input.hideAmberBottles && !input.fineTrayLoaded,
    fineTrayVisible: input.hideAmberBottles && input.fineTrayLoaded,
    oldCameraVisible: !input.fineCameraLoaded,
    fineCameraVisible: input.fineCameraLoaded,
    deskCanisterVisible: !input.fineCanisterLoaded,
  };
}

export interface NamedVisibility {
  name: string;
  visible: boolean;
}

/**
 * Toggle the bottle group's visibility in place. The GLB node is never
 * removed, so restoring is just flipping the flag back. Returns whether
 * the group was found (a renamed asset should fail loudly in tests, not
 * silently leave bottles standing in the tray).
 */
export function applyCountertopVisibility(
  nodes: Iterable<NamedVisibility>,
  hideAmberBottles: boolean,
): boolean {
  const layout = resolveCountertopLayout(hideAmberBottles);
  let found = false;
  for (const node of nodes) {
    if (node.name === AMBER_BOTTLES_NODE_NAME) {
      node.visible = layout.amberBottlesVisible;
      found = true;
    }
  }
  return found;
}
