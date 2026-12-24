/**
 * Darkroom fine assets (issue #23, T5b): sculta parametric rebuilds finished
 * in Blender, shipped as standalone GLBs loaded at runtime — they are NOT
 * merged into immersive-room.glb. Source scripts live in
 * assets/room/darkroom-src/*.sculta; previews/QA in docs/assets/darkroom/.
 *
 * Placement is in three.js room coordinates (Y up), measured against the
 * current room GLB in Blender: sideboard top y=0.7405, x in [-2.28,-1.76],
 * z in [-1.03,0.47] (photo-wall side). Camera keeps the old
 * LIB04_VintageCamera spot, tray takes the amber-bottle zone that T5 (#22)
 * hides (resting on the anti-slip mat, +0.006), canister/tweezers sit on
 * the free front edge clear of the bottle zone. Integration (#31) swaps
 * these into the scene; the old camera and desk canister are hidden at
 * runtime (reversible, GLB nodes kept).
 */
export interface DarkroomAssetPlacement {
  /** File basename the pull reader routes on (bundled modules in loadRoomAssets + scene). */
  fileName: string;
  /** Node-name prefix inside the GLB. */
  nodePrefix: string;
  position: readonly [number, number, number];
  rotationY: number;
}

export const DARKROOM_ASSETS = {
  // Lens faces -Z in glTF space; rotationY=-PI/2 turns it toward +X (into the room).
  camera: {
    fileName: 'darkroom-camera.glb',
    nodePrefix: 'Darkroom_Camera_',
    position: [-1.97, 0.7405, -0.14],
    rotationY: -Math.PI / 2,
  },
  filmCanister: {
    fileName: 'darkroom-film-canister.glb',
    nodePrefix: 'Darkroom_Canister_',
    position: [-1.83, 0.7405, -0.02],
    rotationY: -0.6,
  },
  developingTray: {
    fileName: 'darkroom-developing-tray.glb',
    nodePrefix: 'Darkroom_Tray_',
    position: [-2.02, 0.7465, -0.48],
    rotationY: Math.PI / 2,
  },
  tweezers: {
    fileName: 'darkroom-tweezers.glb',
    nodePrefix: 'Darkroom_Tweezers_',
    position: [-1.825, 0.741, -0.24],
    rotationY: 0.7,
  },
} as const satisfies Record<string, DarkroomAssetPlacement>;

/**
 * World footprints (three.js XZ) at the placements above, from Blender
 * bounds of each GLB (camera 0.145x0.063, canister 0.057x0.035, tray
 * 0.34x0.275, tweezers 0.14x0.016) rotated into room axes. Used by tests
 * to prove no overlap with photo boxes, nightlight or each other.
 */
export type DarkroomAssetKey = keyof typeof DARKROOM_ASSETS;

export const DARKROOM_ASSET_FOOTPRINTS = {
  camera: { minX: -2.002, maxX: -1.938, minZ: -0.213, maxZ: -0.067 },
  filmCanister: { minX: -1.863, maxX: -1.797, minZ: -0.051, maxZ: 0.011 },
  developingTray: { minX: -2.158, maxX: -1.882, minZ: -0.65, maxZ: -0.31 },
  tweezers: { minX: -1.876, maxX: -1.774, minZ: -0.299, maxZ: -0.181 },
} as const satisfies Record<DarkroomAssetKey, { minX: number; maxX: number; minZ: number; maxZ: number }>;

/** Coarse room-GLB props the fine assets replace (hidden, never deleted). */
export const OLD_CAMERA_NODE_NAME = 'LIB04_VintageCamera';
export const OLD_DESK_CANISTER_NODE_NAMES = ['Hero_AI05_FilmCanister'] as const;

/** Liquid surface node: runtime drives emissive/opacity during developing. */
export const DARKROOM_TRAY_LIQUID_NODE = 'Darkroom_Tray_Liquid';

/** Issue #23 budgets: added triangles and texture count across all four GLBs. */
export const DARKROOM_ASSET_BUDGET = { maxTriangles: 6000, maxTextures: 4 } as const;
