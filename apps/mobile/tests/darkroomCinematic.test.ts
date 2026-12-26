import { describe, expect, it } from '@jest/globals';
import {
  CINEMATIC_STAGE,
  cinematicStageForStep,
  developGrainOpacity,
  developVignetteOpacity,
  safelightDecayOpacity,
  stageEnterTransform,
} from '../src/room/darkroomCinematic';
import * as cinematic from '../src/room/darkroomCinematic';

describe('darkroom cinematic round 1', () => {
  it('every core step has a physical stage focus, never a bare card swap', () => {
    for (const step of ['source', 'circle', 'preview', 'develop', 'hang', 'note'] as const) {
      const stage = cinematicStageForStep(step);
      expect(stage.focus).toBeTruthy();
      expect(stage.enterMs).toBeGreaterThanOrEqual(380);
      expect(stage.enterMs).toBeLessThanOrEqual(900);
    }
    expect(CINEMATIC_STAGE.develop.focus).toBe('tray');
    expect(CINEMATIC_STAGE.hang.focus).toBe('wall');
  });

  it('stage enter is a continuous relay: starts dim/low/small, ends exact', () => {
    const start = stageEnterTransform(0, 'develop');
    const end = stageEnterTransform(1, 'develop');
    expect(start.opacity).toBeLessThan(0.2);
    expect(start.translateY).toBeGreaterThan(10);
    expect(start.scale).toBeLessThan(1);
    expect(end).toEqual({ opacity: 1, translateX: 0, translateY: 0, scale: 1 });
    const mid = stageEnterTransform(0.5, 'develop');
    expect(mid.opacity).toBeGreaterThan(start.opacity);
    expect(mid.opacity).toBeLessThan(end.opacity);
  });

  it('safelight decays continuously instead of jumping', () => {
    const values = [0, 0.25, 0.5, 0.75, 1].map(safelightDecayOpacity);
    for (let i = 1; i < values.length; i += 1) {
      expect(Math.abs(values[i] - values[i - 1])).toBeLessThan(0.16);
    }
    expect(values[0]).toBeGreaterThan(values[4]);
  });

  it('develop grain and vignette fade out as the image surfaces', () => {
    expect(developGrainOpacity(0)).toBeGreaterThan(developGrainOpacity(1));
    expect(developGrainOpacity(1)).toBeGreaterThan(0);
    expect(developVignetteOpacity(0)).toBeGreaterThan(developVignetteOpacity(1));
  });

  it('round 2: room dim follows stage focus', () => {
    expect(cinematic.roomDimForStep('develop') > cinematic.roomDimForStep('source')).toBe(true);
    expect(cinematic.dampValue(0,1)).toBeGreaterThan(0);
    expect(cinematic.dampValue(0,1)).toBeLessThan(0.2);
  });

  it('round 3: dust motes in safelight', () => {
    expect(cinematic.dustMotes().length === 18).toBe(true);
    expect(cinematic.dustOpacity(0.5,1)).toBeGreaterThan(cinematic.dustOpacity(0.5,0));
  });

  it('round 4: exposure curve for develop', () => {
    expect(cinematic.developExposure(0).blur > cinematic.developExposure(1).blur).toBe(true);
    expect(cinematic.developExposure(1).warmOverlay).toBe(0);
  });

  it('round 5: hang sway with weight', () => {
    expect(Math.abs(cinematic.hangSway(1).rotate - 1.5) < 0.2).toBe(true);
    expect(cinematic.hangSway(0).translateY).toBe(120);
  });

  it('round 6: flashlight ambient dim', () => {
    expect(cinematic.previewAmbientDim(1) > cinematic.previewAmbientDim(0)).toBe(true);
  });

  it('round 7: filmstrip stagger', () => {
    expect(cinematic.filmstripStaggerMs(3) === 165).toBe(true);
    expect(cinematic.filmstripEnter(1,0).opacity).toBe(1);
  });

  it('round 8: note flip shadow', () => {
    expect(cinematic.noteFlipShadow(0.5).opacity > cinematic.noteFlipShadow(0).opacity).toBe(true);
  });

  it('round 9: safelight warmth decay to warm light', () => {
    expect(cinematic.safelightWarmthForStep('develop') === 1).toBe(true);
    expect(cinematic.warmthColor(1)).toContain('196');
  });

  it('round 20: shared photo relay peaks mid-transition', () => {
    expect(cinematic.sharedPhotoRelay(0).opacity).toBeCloseTo(0);
    expect(cinematic.sharedPhotoRelay(0.5).opacity).toBeCloseTo(1);
    expect(cinematic.sharedPhotoRelay(0.5).scale).toBeGreaterThan(cinematic.sharedPhotoRelay(0).scale);
    expect(cinematic.CINEMATIC_ROUNDS).toBe(20);
  });

  it('round 19: flip faces stay 180 apart', () => {
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const f = cinematic.noteFlipFaces(t);
      expect(f.backDeg - f.frontDeg).toBeCloseTo(180);
    }
    expect(cinematic.noteFlipFaces(1).backDeg).toBe(360);
  });

  it('round 18: hang pivot at clip, shadow counter-moves', () => {
    expect(cinematic.HANG_PIVOT_ORIGIN).toBe('50% 0%');
    expect(cinematic.hangShadow(1).opacity).toBeGreaterThan(cinematic.hangShadow(0).opacity);
    expect(cinematic.hangShadow(0).translateX).toBeGreaterThan(0);
  });

  it('round 17: focus drives camera direction and origin', () => {
    expect(cinematic.focusCamera('hang').y).toBeLessThan(0);
    expect(cinematic.focusCamera('develop').y).toBeGreaterThan(0);
    expect(cinematic.focusCamera('circle').x).toBeGreaterThan(0);
    expect(cinematic.focusCamera('develop').origin).toContain('%');
  });

  it('round 16: dust drift wraps softly', () => {
    expect(cinematic.dustDrift(0, 0).opacity).toBeCloseTo(0);
    expect(cinematic.dustDrift(0, 0.5).opacity).toBeCloseTo(1);
    expect(Math.abs(cinematic.dustDrift(0.2, 0.3).dx)).toBeLessThanOrEqual(7);
  });

  it('round 15: grain is deterministic fine scatter, vignette soft-edged', () => {
    const a = cinematic.grainDots(40); const b = cinematic.grainDots(40);
    expect(a).toEqual(b);
    expect(a.every((d) => d.r < 1 && d.x >= 0 && d.x <= 100)).toBe(true);
    expect(cinematic.VIGNETTE_STOPS[0].opacity).toBe(0);
    expect(cinematic.VIGNETTE_STOPS[2].opacity).toBeGreaterThan(0.7);
  });

  it('round 14: reduced motion shortens but never hard-cuts', () => {
    expect(cinematic.crossfadeExitMs(true)).toBeGreaterThan(0);
    expect(cinematic.crossfadeExitMs(true)).toBeLessThan(cinematic.crossfadeExitMs(false));
    expect(cinematic.filmstripDelayMs(4, true)).toBe(0);
  });

  it('round 13: filmstrip cascade is capped and ordered', () => {
    expect(cinematic.filmstripStaggerMs(0)).toBe(0);
    expect(cinematic.filmstripStaggerMs(20)).toBe(440);
    expect(cinematic.filmstripEnter(0.5, 3).opacity).toBeLessThan(cinematic.filmstripEnter(0.5, 0).opacity);
  });

  it('round 12: dim and warmth share slow transitions', () => {
    expect(cinematic.DIM_TRANSITION_MS).toBeGreaterThan(500);
    expect(cinematic.WARMTH_TRANSITION_MS).toBeGreaterThan(cinematic.DIM_TRANSITION_MS);
    expect(cinematic.previewDimTarget(true)).toBeGreaterThan(cinematic.previewDimTarget(false));
  });

  it('round 11: crossfade exit and light wash are continuous', () => {
    expect(cinematic.crossfadeExitTransform(0).opacity).toBe(1);
    expect(cinematic.crossfadeExitTransform(1).opacity).toBeLessThan(0.1);
    expect(cinematic.transitionWashOpacity(0)).toBe(0);
    expect(cinematic.transitionWashOpacity(0.5)).toBeGreaterThan(0.15);
    expect(cinematic.transitionWashOpacity(1)).toBeCloseTo(0);
  });

  it('round 10: unified timing and reduced motion', () => {
    expect(cinematic.cinematicEnterMs('develop', true) < cinematic.cinematicEnterMs('develop')).toBe(true);
    expect(cinematic.cinematicEnterMs('develop', true)).toBeGreaterThan(200);
  });
});
