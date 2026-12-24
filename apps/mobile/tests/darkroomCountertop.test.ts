import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, test } from '@jest/globals';
import { resolveRoomNodeAction } from '../src/room/bridgeProtocol';
import {
  AMBER_BOTTLES_FOOTPRINT,
  DARKROOM_COUNTERTOP_DEFAULTS,
  DEVELOPING_TRAY_PLACEHOLDER,
  NIGHTLIGHT_NODE_NAME,
  SAFETY_LIGHT,
  SIDEBOARD_TOP,
  applyCountertopVisibility,
  resolveCountertopLayout,
  safetyLightBreathIntensity,
} from '../src/room/darkroomCountertop';

const readMobile = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

describe('darkroom countertop runtime layout (T5)', () => {
  test('defaults hide the amber bottles and show the tray placeholder, reversibly', () => {
    expect(DARKROOM_COUNTERTOP_DEFAULTS.hideAmberBottles).toBe(true);
    expect(resolveCountertopLayout(true)).toEqual({
      amberBottlesVisible: false,
      trayPlaceholderVisible: true,
    });
    // Restoring the bottles must retire the placeholder so they never overlap.
    expect(resolveCountertopLayout(false)).toEqual({
      amberBottlesVisible: true,
      trayPlaceholderVisible: false,
    });
  });

  test('applyCountertopVisibility toggles only the bottle group, never deletes it', () => {
    const nodes = [
      { name: 'LIB04_AmberBottles', visible: true },
      { name: 'LIB04_VintageCamera', visible: true },
      { name: 'Darkroom_PhotoBox1', visible: true },
      { name: 'Darkroom_MiniNightlight', visible: true },
      { name: 'Hero_AI06_OpenDiary', visible: true },
    ];
    applyCountertopVisibility(nodes, true);
    expect(nodes.map((n) => n.visible)).toEqual([false, true, true, true, true]);
    applyCountertopVisibility(nodes, false);
    expect(nodes.map((n) => n.visible)).toEqual([true, true, true, true, true]);
    expect(nodes).toHaveLength(5);
  });

  test('tray + mat sit on the freed mid-counter and cover the bottle footprint', () => {
    const tray = DEVELOPING_TRAY_PLACEHOLDER;
    // Mat covers the measured bottle footprint (baked contact-shadow area).
    expect(tray.matCenterZ - tray.matLengthZ / 2).toBeLessThanOrEqual(AMBER_BOTTLES_FOOTPRINT.minZ);
    expect(tray.matCenterZ + tray.matLengthZ / 2).toBeGreaterThanOrEqual(AMBER_BOTTLES_FOOTPRINT.maxZ);
    expect(tray.matCenterX - tray.matDepthX / 2).toBeLessThanOrEqual(AMBER_BOTTLES_FOOTPRINT.minX);
    expect(tray.matCenterX + tray.matDepthX / 2).toBeGreaterThanOrEqual(AMBER_BOTTLES_FOOTPRINT.maxX);
    // Tray itself also covers the footprint along the wall.
    expect(tray.centerZ - tray.lengthZ / 2).toBeLessThanOrEqual(AMBER_BOTTLES_FOOTPRINT.minZ);
    expect(tray.centerZ + tray.lengthZ / 2).toBeGreaterThanOrEqual(AMBER_BOTTLES_FOOTPRINT.maxZ);
    // Everything stays on the sideboard top (1.50 x 0.52 m, surface y = 0.7405).
    expect(tray.matCenterX - tray.matDepthX / 2).toBeGreaterThanOrEqual(SIDEBOARD_TOP.minX);
    expect(tray.matCenterX + tray.matDepthX / 2).toBeLessThanOrEqual(SIDEBOARD_TOP.maxX);
    expect(tray.matCenterZ - tray.matLengthZ / 2).toBeGreaterThanOrEqual(SIDEBOARD_TOP.minZ);
    expect(tray.matCenterZ + tray.matLengthZ / 2).toBeLessThanOrEqual(SIDEBOARD_TOP.maxZ);
    expect(tray.baseY).toBeGreaterThanOrEqual(SIDEBOARD_TOP.surfaceY);
    // Freed run is ~0.47 m; the tray fits inside it without touching the
    // camera (z >= -0.29) or the nightlight (z <= -0.798).
    expect(tray.matCenterZ + tray.matLengthZ / 2).toBeLessThan(-0.29);
    expect(tray.matCenterZ - tray.matLengthZ / 2).toBeGreaterThan(-0.798);
  });

  test('safety light is warm amber-red and breathes within bounds', () => {
    expect(SAFETY_LIGHT.emissiveHex).toMatch(/^#[0-9A-F]{6}$/i);
    const r = parseInt(SAFETY_LIGHT.emissiveHex.slice(1, 3), 16);
    const g = parseInt(SAFETY_LIGHT.emissiveHex.slice(3, 5), 16);
    const b = parseInt(SAFETY_LIGHT.emissiveHex.slice(5, 7), 16);
    // Warm amber-red: red dominant, some green (amber), little blue; not pure red.
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(g).toBeGreaterThan(0);
    const samples = Array.from({ length: 81 }, (_, i) =>
      safetyLightBreathIntensity((i / 80) * SAFETY_LIGHT.breathPeriodSec),
    );
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(SAFETY_LIGHT.minIntensity);
    expect(Math.max(...samples)).toBeLessThanOrEqual(SAFETY_LIGHT.maxIntensity);
    expect(Math.max(...samples) - Math.min(...samples)).toBeGreaterThan(0.2);
    // Periodic and finite for any elapsed time.
    expect(safetyLightBreathIntensity(1.3)).toBeCloseTo(
      safetyLightBreathIntensity(1.3 + SAFETY_LIGHT.breathPeriodSec),
    );
    expect(Number.isFinite(safetyLightBreathIntensity(3600))).toBe(true);
    // Safety light is off outside the darkroom flow; T4 turns it on.
    expect(DARKROOM_COUNTERTOP_DEFAULTS.safetyLightOn).toBe(false);
  });

  test('countertop taps still open the darkroom at the photowall station', () => {
    for (const name of [
      DEVELOPING_TRAY_PLACEHOLDER.trayNodeName,
      DEVELOPING_TRAY_PLACEHOLDER.matNodeName,
      NIGHTLIGHT_NODE_NAME,
      'Darkroom_NightlightBase',
      'Darkroom_PhotoBox1',
      'Darkroom_PhotoBox2',
      'Darkroom_Sideboard_Top',
      'LIB04_VintageCamera_Mesh',
      'LIB04_AmberBottles_Mesh',
      'Deco_TwineGarlands',
    ]) {
      expect(resolveRoomNodeAction([name])).toMatchObject({
        action: 'open_darkroom',
        stationId: 'photowall',
      });
    }
    // Desk diary and film canister are untouched by T5 (entry removal is T3).
    expect(resolveRoomNodeAction(['Diary_Cover'])).toMatchObject({
      action: 'focus_station',
      stationId: 'desk',
    });
    expect(resolveRoomNodeAction(['Hero_FilmCanister_Mesh', 'Hero_AI05_FilmCanister'])).toMatchObject(
      { action: 'open_darkroom', stationId: 'desk' },
    );
  });

  test('scene wires the countertop runtime without re-exporting the GLB', () => {
    const scene = readMobile('src/components/RoomScene3DDom.tsx');
    expect(scene).toContain('darkroomCountertop');
    expect(scene).toContain('safetyLightOn');
    expect(scene).toContain('hideAmberBottles');
    // Hidden nodes must not swallow taps.
    expect(scene).toContain('if (hidden) continue;');
  });
});

export {};
