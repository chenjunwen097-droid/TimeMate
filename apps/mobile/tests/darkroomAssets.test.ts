import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, test } from '@jest/globals';
import { DARKROOM_ASSETS, DARKROOM_ASSET_BUDGET, DARKROOM_TRAY_LIQUID_NODE } from '../src/room/darkroomAssets';

interface GlbJson {
  nodes?: { name?: string; mesh?: number }[];
  meshes?: { primitives: { indices?: number; attributes: Record<string, number> }[] }[];
  accessors?: { count: number }[];
  images?: { mimeType?: string }[];
}

function readGlb(fileName: string): GlbJson {
  const buf = readFileSync(join(__dirname, '..', 'assets', 'room', fileName));
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as GlbJson;
}

function triangles(glb: GlbJson): number {
  let total = 0;
  for (const mesh of glb.meshes ?? []) {
    for (const prim of mesh.primitives) {
      const count = glb.accessors?.[prim.indices ?? prim.attributes.POSITION]?.count ?? 0;
      total += count / 3;
    }
  }
  return total;
}

describe('darkroom fine assets (issue #23)', () => {
  const entries = Object.values(DARKROOM_ASSETS);

  test('all four GLBs exist, carry prefixed nodes and UVs', () => {
    for (const asset of entries) {
      const glb = readGlb(asset.fileName);
      const names = (glb.nodes ?? []).map((n) => n.name ?? '');
      expect(names.length).toBeGreaterThan(0);
      expect(names.every((n) => n.startsWith(asset.nodePrefix))).toBe(true);
      for (const mesh of glb.meshes ?? []) {
        for (const prim of mesh.primitives) {
          expect(prim.attributes.TEXCOORD_0).toBeDefined();
        }
      }
    }
  });

  test('triangle and texture budgets hold (<= +6k tris, <= 4 textures)', () => {
    let tris = 0;
    let textures = 0;
    for (const asset of entries) {
      const glb = readGlb(asset.fileName);
      tris += triangles(glb);
      textures += glb.images?.length ?? 0;
      for (const img of glb.images ?? []) expect(img.mimeType).toBe('image/webp');
    }
    expect(tris).toBeLessThanOrEqual(DARKROOM_ASSET_BUDGET.maxTriangles);
    expect(textures).toBeLessThanOrEqual(DARKROOM_ASSET_BUDGET.maxTextures);
    expect(textures).toBeGreaterThanOrEqual(1); // canister label with text
  });

  test('tray liquid stays a separate runtime-addressable node', () => {
    const glb = readGlb(DARKROOM_ASSETS.developingTray.fileName);
    expect((glb.nodes ?? []).some((n) => n.name === DARKROOM_TRAY_LIQUID_NODE)).toBe(true);
  });

  test('placements sit on the sideboard top (y=0.74, measured from room GLB)', () => {
    for (const asset of entries) {
      const [x, y, z] = asset.position;
      expect(y).toBeGreaterThanOrEqual(0.74);
      expect(y).toBeLessThan(0.75);
      expect(x).toBeGreaterThanOrEqual(-2.28);
      expect(x).toBeLessThanOrEqual(-1.76);
      expect(z).toBeGreaterThanOrEqual(-1.03);
      expect(z).toBeLessThanOrEqual(0.47);
    }
  });
});
