/**
 * Darkroom fine assets (issue #23, T5b): sculta parametric rebuilds finished
 * in Blender, shipped as standalone GLBs loaded at runtime — they are NOT
 * merged into immersive-room.glb. Source scripts live in
 * assets/room/darkroom-src/*.sculta; previews/QA in docs/assets/darkroom/.
 *
 * Placement is in three.js room coordinates (Y up), measured against the
 * current room GLB in Blender: sideboard top y=0.74, x in [-2.28,-1.76],
 * z in [-1.03,0.47] (photo-wall side). Camera keeps the old
 * LIB04_VintageCamera spot, tray takes the amber-bottle zone that T5 (#22)
 * hides, canister/tweezers sit on the free front edge. Scene wiring that
 * swaps these in for the T5 placeholders lands after #22 merges; this
 * registry + the multi-GLB pull reader are the minimal seam for it.
 */
export interface DarkroomAssetPlacement {
  /** File basename the pull reader routes on (bundled modules live in loadRoomAssets). */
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
    position: [-1.97, 0.74, -0.14],
    rotationY: -Math.PI / 2,
  },
  filmCanister: {
    fileName: 'darkroom-film-canister.glb',
    nodePrefix: 'Darkroom_Canister_',
    position: [-1.845, 0.74, -0.005],
    rotationY: -0.6,
  },
  developingTray: {
    fileName: 'darkroom-developing-tray.glb',
    nodePrefix: 'Darkroom_Tray_',
    position: [-2.02, 0.74, -0.48],
    rotationY: Math.PI / 2,
  },
  tweezers: {
    fileName: 'darkroom-tweezers.glb',
    nodePrefix: 'Darkroom_Tweezers_',
    position: [-1.845, 0.741, -0.3],
    rotationY: 0.7,
  },
} as const satisfies Record<string, DarkroomAssetPlacement>;

/** Liquid surface node: runtime drives emissive/opacity during developing. */
export const DARKROOM_TRAY_LIQUID_NODE = 'Darkroom_Tray_Liquid';

/** Issue #23 budgets: added triangles and texture count across all four GLBs. */
export const DARKROOM_ASSET_BUDGET = { maxTriangles: 6000, maxTextures: 4 } as const;
