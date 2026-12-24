import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, test } from '@jest/globals';
import { resolveRoomNodeAction } from '../src/room/bridgeProtocol';
import {
  DARKROOM_ASSET_FOOTPRINTS,
  DARKROOM_ASSETS,
  OLD_CAMERA_NODE_NAME,
  OLD_DESK_CANISTER_NODE_NAMES,
} from '../src/room/darkroomAssets';
import {
  AMBER_BOTTLES_FOOTPRINT,
  DEVELOPING_TRAY_PLACEHOLDER,
  SIDEBOARD_TOP,
  resolveAssetIntegrationLayout,
} from '../src/room/darkroomCountertop';
import { darkroomAssetGlbUrl } from '../src/room/glbPullLoader';

const readMobile = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');
const overlaps = (
  a: { minX: number; maxX: number; minZ: number; maxZ: number },
  b: { minX: number; maxX: number; minZ: number; maxZ: number },
) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

describe('darkroom fine-asset integration (issue #31)', () => {
  test('fine tray replaces placeholder only once loaded; bottles restore retires both', () => {
    expect(
      resolveAssetIntegrationLayout({
        hideAmberBottles: true,
        fineTrayLoaded: false,
        fineCameraLoaded: false,
        fineCanisterLoaded: false,
      }),
    ).toEqual({
      amberBottlesVisible: false,
      trayMatVisible: true,
      trayPlaceholderVisible: true,
      fineTrayVisible: false,
      oldCameraVisible: true,
      fineCameraVisible: false,
      deskCanisterVisible: true,
    });
    expect(
      resolveAssetIntegrationLayout({
        hideAmberBottles: true,
        fineTrayLoaded: true,
        fineCameraLoaded: true,
        fineCanisterLoaded: true,
      }),
    ).toEqual({
      amberBottlesVisible: false,
      trayMatVisible: true,
      trayPlaceholderVisible: false,
      fineTrayVisible: true,
      oldCameraVisible: false,
      fineCameraVisible: true,
      deskCanisterVisible: false,
    });
    // Restoring bottles: tray (fine or placeholder) retires, no overlap;
    // camera swap is independent of the bottle zone.
    expect(
      resolveAssetIntegrationLayout({
        hideAmberBottles: false,
        fineTrayLoaded: true,
        fineCameraLoaded: true,
        fineCanisterLoaded: true,
      }),
    ).toMatchObject({
      amberBottlesVisible: true,
      trayPlaceholderVisible: false,
      fineTrayVisible: false,
      oldCameraVisible: false,
      fineCameraVisible: true,
      deskCanisterVisible: false,
    });
  });

  test('placements fit the sideboard and clear boxes, nightlight and each other', () => {
    const boxes = { minX: -2.1302, maxX: -1.8698, minZ: 0.042, maxZ: 0.358 };
    const nightlight = { minX: -2.026, maxX: -1.934, minZ: -0.886, maxZ: -0.794 };
    const entries = Object.entries(DARKROOM_ASSET_FOOTPRINTS);
    for (const [, fp] of entries) {
      expect(fp.minX).toBeGreaterThanOrEqual(SIDEBOARD_TOP.minX);
      expect(fp.maxX).toBeLessThanOrEqual(SIDEBOARD_TOP.maxX);
      expect(fp.minZ).toBeGreaterThanOrEqual(SIDEBOARD_TOP.minZ);
      expect(fp.maxZ).toBeLessThanOrEqual(SIDEBOARD_TOP.maxZ);
      expect(overlaps(fp, boxes)).toBe(false);
      expect(overlaps(fp, nightlight)).toBe(false);
    }
    for (let i = 0; i < entries.length; i += 1) {
      for (let j = i + 1; j < entries.length; j += 1) {
        expect(overlaps(entries[i][1], entries[j][1])).toBe(false);
      }
    }
    // Tray sits in the freed bottle zone; canister/tweezers clear it so
    // restoring the bottles never overlaps them.
    expect(overlaps(DARKROOM_ASSET_FOOTPRINTS.developingTray, AMBER_BOTTLES_FOOTPRINT)).toBe(true);
    expect(overlaps(DARKROOM_ASSET_FOOTPRINTS.filmCanister, AMBER_BOTTLES_FOOTPRINT)).toBe(false);
    expect(overlaps(DARKROOM_ASSET_FOOTPRINTS.tweezers, AMBER_BOTTLES_FOOTPRINT)).toBe(false);
    // Retained anti-slip mat is an obstacle for everything except the tray
    // sitting on it (tweezers once sank 39mm into its edge).
    const mat = {
      minX: DEVELOPING_TRAY_PLACEHOLDER.matCenterX - DEVELOPING_TRAY_PLACEHOLDER.matDepthX / 2,
      maxX: DEVELOPING_TRAY_PLACEHOLDER.matCenterX + DEVELOPING_TRAY_PLACEHOLDER.matDepthX / 2,
      minZ: DEVELOPING_TRAY_PLACEHOLDER.matCenterZ - DEVELOPING_TRAY_PLACEHOLDER.matLengthZ / 2,
      maxZ: DEVELOPING_TRAY_PLACEHOLDER.matCenterZ + DEVELOPING_TRAY_PLACEHOLDER.matLengthZ / 2,
    };
    for (const [key, fp] of entries) {
      if (key !== 'developingTray') expect(overlaps(fp, mat)).toBe(false);
    }
    // Tray rests on the anti-slip mat; others on the sideboard surface.
    expect(DARKROOM_ASSETS.developingTray.position[1]).toBeCloseTo(SIDEBOARD_TOP.surfaceY + 0.006);
    expect(DARKROOM_ASSETS.camera.position[1]).toBeCloseTo(SIDEBOARD_TOP.surfaceY);
    expect(DARKROOM_ASSETS.filmCanister.position[1]).toBeCloseTo(SIDEBOARD_TOP.surfaceY);
  });

  test('fine-asset taps route like T3: camera preselects, tray/canister open darkroom', () => {
    expect(resolveRoomNodeAction([`${DARKROOM_ASSETS.camera.nodePrefix}body`])).toMatchObject({
      action: 'open_darkroom',
      stationId: 'photowall',
      darkroomIntent: 'camera',
    });
    for (const name of [
      `${DARKROOM_ASSETS.developingTray.nodePrefix}tray_body`,
      `${DARKROOM_ASSETS.filmCanister.nodePrefix}body`,
      `${DARKROOM_ASSETS.tweezers.nodePrefix}arm`,
    ]) {
      const act = resolveRoomNodeAction([name]);
      expect(act).toMatchObject({ action: 'open_darkroom', stationId: 'photowall' });
      expect(act?.darkroomIntent).toBeUndefined();
    }
  });

  test('native pull asks for the registered file name; web keeps the bundled URL', () => {
    expect(
      darkroomAssetGlbUrl('darkroom-camera.glb', 'file:///android_asset/index.android.bundle', 'file:///'),
    ).toBe('asset:///www.bundle/darkroom-camera.glb');
    expect(
      darkroomAssetGlbUrl('darkroom-camera.glb', 'https://example.test/assets/cam.abc.glb', 'https://example.test/'),
    ).toBe('https://example.test/assets/cam.abc.glb');
  });

  test('scene loads fine assets and hides old camera/desk canister reversibly', () => {
    const scene = readMobile('src/components/RoomScene3DDom.tsx');
    expect(scene).toContain('DARKROOM_ASSETS');
    expect(scene).toContain('OLD_CAMERA_NODE_NAME');
    expect(scene).toContain('OLD_DESK_CANISTER_NODE_NAMES');
    expect(OLD_CAMERA_NODE_NAME).toBe('LIB04_VintageCamera');
    expect(OLD_DESK_CANISTER_NODE_NAMES).toEqual(['Hero_AI05_FilmCanister']);
    // Hidden nodes must not swallow taps.
    expect(scene).toContain('if (hidden) continue;');
  });

  test('old-prop node names really exist in the room GLB; footprints centre on placements', () => {
    const buf = readFileSync(join(__dirname, '..', 'assets', 'room', 'immersive-room.glb'));
    const jsonLen = buf.readUInt32LE(12);
    const glb = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as {
      nodes?: { name?: string }[];
    };
    const names = new Set((glb.nodes ?? []).map((n) => n.name));
    expect(names.has(OLD_CAMERA_NODE_NAME)).toBe(true);
    for (const name of OLD_DESK_CANISTER_NODE_NAMES) expect(names.has(name)).toBe(true);
    for (const [key, fp] of Object.entries(DARKROOM_ASSET_FOOTPRINTS)) {
      const [x, , z] = DARKROOM_ASSETS[key as keyof typeof DARKROOM_ASSETS].position;
      expect((fp.minX + fp.maxX) / 2).toBeCloseTo(x, 2);
      expect((fp.minZ + fp.maxZ) / 2).toBeCloseTo(z, 2);
    }
  });
});

export {};
