import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, test } from '@jest/globals';
import {
  TRAY_LIQUID_MODES,
  liquidAgitationForStep,
  liquidModeForStep,
  rippleAmplitude,
} from '../src/room/darkroomLiquid';
import { ritualLightForStep } from '../src/room/darkroomRitual';

describe('tray liquid look (PR #32 feedback: opaque brown slab, no flow)', () => {
  test('developer is translucent amber, rinse is clearer still', () => {
    const dev = TRAY_LIQUID_MODES.developer;
    const rinse = TRAY_LIQUID_MODES.rinse;
    expect(dev.opacity).toBeGreaterThanOrEqual(0.55);
    expect(dev.opacity).toBeLessThanOrEqual(0.75);
    expect(rinse.opacity).toBeLessThan(dev.opacity);
    expect(rinse.opacity).toBeGreaterThanOrEqual(0.3);
    // Glossy surface so highlights read as liquid, not matte plastic.
    expect(dev.roughness).toBeLessThanOrEqual(0.12);
    expect(rinse.roughness).toBeLessThanOrEqual(0.12);
  });

  test('GLB liquid material itself is translucent (not an opaque slab)', () => {
    const buf = readFileSync(
      join(__dirname, '..', 'assets', 'room', 'darkroom-developing-tray.glb'),
    );
    const jsonLen = buf.readUInt32LE(12);
    const glb = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen)) as {
      materials?: {
        name?: string;
        alphaMode?: string;
        pbrMetallicRoughness?: { baseColorFactor?: number[]; roughnessFactor?: number };
      }[];
    };
    const liquid = (glb.materials ?? []).find((m) => m.name === 'tray_liquid');
    expect(liquid).toBeDefined();
    expect(liquid?.alphaMode).toBe('BLEND');
    const alpha = liquid?.pbrMetallicRoughness?.baseColorFactor?.[3] ?? 1;
    expect(alpha).toBeGreaterThanOrEqual(0.55);
    expect(alpha).toBeLessThanOrEqual(0.75);
    expect(liquid?.pbrMetallicRoughness?.roughnessFactor ?? 1).toBeLessThanOrEqual(0.12);
  });

  test('mode and agitation follow the ritual step', () => {
    expect(liquidModeForStep('develop')).toBe('developer');
    expect(liquidModeForStep('rinse')).toBe('rinse');
    expect(liquidModeForStep('source')).toBe('developer');
    // Agitation peaks while developing/rinsing, idle surface still moves.
    expect(liquidAgitationForStep('develop')).toBe(1);
    expect(liquidAgitationForStep('rinse')).toBe(0.85);
    expect(liquidAgitationForStep('source')).toBeGreaterThan(0);
    expect(liquidAgitationForStep('source')).toBeLessThan(0.4);
  });

  test('ripple amplitude scales with agitation but never fully stops', () => {
    expect(rippleAmplitude(0)).toBeGreaterThan(0);
    expect(rippleAmplitude(1)).toBeGreaterThan(rippleAmplitude(0) * 2);
    expect(rippleAmplitude(1)).toBeLessThanOrEqual(0.0025);
  });

  test('ritual light state carries liquid mode + agitation to the scene', () => {
    const dev = ritualLightForStep('develop', 'ritual', true);
    expect(dev.liquidMode).toBe('developer');
    expect(dev.liquidAgitation).toBe(1);
    // Core print only: develop carries the liquid in both stored modes.
    const quick = ritualLightForStep('develop', 'quick', true);
    expect(quick.liquidMode).toBe('developer');
    expect(quick.liquidAgitation).toBe(1);
    const hang = ritualLightForStep('hang', 'ritual', true);
    expect(hang.liquidAgitation).toBeLessThan(0.4);
  });

  test('scene animates the liquid (shader time uniform, not a static texture)', () => {
    const scene = readFileSync(
      join(__dirname, '..', 'src', 'components', 'RoomScene3DDom.tsx'),
      'utf8',
    );
    expect(scene).toContain('uLiquidTime');
    expect(scene).toContain('uLiquidAgitation');
    expect(scene).toContain('DARKROOM_TRAY_LIQUID_NODE');
  });
});
