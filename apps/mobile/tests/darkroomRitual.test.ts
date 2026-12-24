import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  darkroomPanelRatio,
  darkroomStepAfterSource,
  nextDarkroomStep,
  type DarkroomFlowStep,
} from '../src/room/darkroomFlow';
import {
  BRIGHTNESS_CHOICES,
  DARKROOM_PREFS_KEY,
  DEFAULT_DARKROOM_PREFS,
  RITUAL_DURATIONS_MS,
  brightnessFactor,
  brightnessNeedsBake,
  commitStatusMessage,
  createSerializedDarkroomPrefsSaver,
  curtainNeededForAtmosphere,
  developProgressAfterDrag,
  loadDarkroomPrefs,
  parseDarkroomPrefs,
  quickAnimationTotalMs,
  ritualAnimationTotalMs,
  resolveLoadedDarkroomPrefs,
  ritualLightForStep,
  safelightHint,
  saveDarkroomPrefs,
  serializeDarkroomPrefs,
  skipAccelerationMs,
  type DarkroomPrefsStore,
} from '../src/room/darkroomRitual';
import {
  brightnessBakeHtml,
  decodeBase64ToBytes,
  parseBrightnessBakeMessage,
} from '../src/room/darkroomBrightness';

const readMobile = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

function fakeStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  const store: DarkroomPrefsStore = {
    getItemAsync: async (key) => data[key] ?? null,
    setItemAsync: async (key, value) => {
      data[key] = value;
    },
  };
  return { store, data };
}

describe('darkroom ritual steps (#25 T4)', () => {
  test('ritual order: source -> circle -> preview -> canister -> brightness -> exposure -> develop -> rinse -> hang -> note', () => {
    const order: DarkroomFlowStep[] = [
      'source',
      'circle',
      'preview',
      'canister',
      'brightness',
      'exposure',
      'develop',
      'rinse',
      'hang',
      'note',
    ];
    for (let i = 0; i < order.length - 1; i += 1) {
      expect(nextDarkroomStep(order[i], 'ritual')).toBe(order[i + 1]);
    }
    expect(nextDarkroomStep('note', 'ritual')).toBeNull();
  });

  test('quick mode is its own short line: pick -> develop a moment -> hang -> note', () => {
    expect(darkroomStepAfterSource('upload', 'quick')).toBe('develop');
    expect(darkroomStepAfterSource('camera', 'quick')).toBe('develop');
    expect(darkroomStepAfterSource('memory', 'quick')).toBe('develop');
    expect(nextDarkroomStep('develop', 'quick')).toBe('hang');
    expect(nextDarkroomStep('hang', 'quick')).toBe('note');
    // Ritual routing is unchanged from T3.
    expect(darkroomStepAfterSource('memory', 'ritual')).toBe('circle');
    expect(darkroomStepAfterSource('upload', 'ritual')).toBe('preview');
  });

  test('ritual panels stay half height so rope and countertop stay in frame', () => {
    for (const step of ['canister', 'brightness', 'exposure', 'develop', 'rinse'] as const) {
      expect(darkroomPanelRatio(step)).toBeGreaterThanOrEqual(0.55);
      expect(darkroomPanelRatio(step)).toBeLessThanOrEqual(0.62);
    }
  });

  test('timing budget: canister ~3s, exposure ~1s, develop <=6s, quick develop a moment', () => {
    expect(RITUAL_DURATIONS_MS.canister).toBe(3000);
    expect(RITUAL_DURATIONS_MS.exposure).toBe(1000);
    expect(RITUAL_DURATIONS_MS.develop).toBeLessThanOrEqual(6000);
    expect(RITUAL_DURATIONS_MS.quickDevelop).toBeLessThanOrEqual(2000);
    expect(ritualAnimationTotalMs()).toBeGreaterThanOrEqual(18000);
    expect(ritualAnimationTotalMs()).toBeLessThanOrEqual(22000);
    expect(quickAnimationTotalMs()).toBeLessThanOrEqual(15000);
  });

  test('skip accelerates to the end of the current animation, never cuts it', () => {
    expect(skipAccelerationMs(6000)).toBe(200);
    expect(skipAccelerationMs(1000)).toBe(200);
    expect(skipAccelerationMs(120)).toBe(120);
    expect(skipAccelerationMs(0)).toBe(0);
  });

  test('dragging the tray speeds the develop up, clamped at done', () => {
    expect(developProgressAfterDrag(0, 0)).toBe(0);
    expect(developProgressAfterDrag(0.2, 100)).toBeGreaterThan(0.2);
    expect(developProgressAfterDrag(0.95, 100000)).toBe(1);
    expect(developProgressAfterDrag(0.5, -50)).toBe(0.5);
  });

  test('brightness: three human choices, default normal, only off-normal bakes a copy', () => {
    expect(BRIGHTNESS_CHOICES.map((c) => c.label)).toEqual(['亮一点', '正好', '暗一点']);
    expect(DEFAULT_DARKROOM_PREFS).toEqual({ mode: 'ritual', safetyLightOn: true });
    expect(brightnessFactor('brighter')).toBeGreaterThan(1);
    expect(brightnessFactor('normal')).toBe(1);
    expect(brightnessFactor('darker')).toBeLessThan(1);
    expect(brightnessNeedsBake('normal')).toBe(false);
    expect(brightnessNeedsBake('brighter')).toBe(true);
    expect(brightnessNeedsBake('darker')).toBe(true);
  });

  test('safelight defaults on; prefs round-trip and corrupt data falls back', () => {
    expect(DEFAULT_DARKROOM_PREFS.safetyLightOn).toBe(true);
    expect(DEFAULT_DARKROOM_PREFS.mode).toBe('ritual');
    const prefs = { mode: 'quick', safetyLightOn: false } as const;
    expect(parseDarkroomPrefs(serializeDarkroomPrefs(prefs))).toEqual(prefs);
    // Brightness is per-ritual (default 正好 each time), never persisted;
    // a legacy stored value is ignored, not revived.
    expect(serializeDarkroomPrefs(prefs)).not.toContain('brightness');
    expect(
      parseDarkroomPrefs('{"mode":"quick","safetyLightOn":false,"brightness":"darker"}'),
    ).toEqual(prefs);
    expect(parseDarkroomPrefs(null)).toEqual(DEFAULT_DARKROOM_PREFS);
    expect(parseDarkroomPrefs('not json')).toEqual(DEFAULT_DARKROOM_PREFS);
    expect(parseDarkroomPrefs('{"mode":"weird","safetyLightOn":"yes"}')).toEqual(
      DEFAULT_DARKROOM_PREFS,
    );
  });

  test('mode and safelight choices are remembered across opens', async () => {
    const { store, data } = fakeStore();
    expect(await loadDarkroomPrefs(store)).toEqual(DEFAULT_DARKROOM_PREFS);
    await saveDarkroomPrefs({ mode: 'quick', safetyLightOn: false }, store);
    expect(data[DARKROOM_PREFS_KEY]).toBeTruthy();
    expect(await loadDarkroomPrefs(store)).toEqual({ mode: 'quick', safetyLightOn: false });
    const broken: DarkroomPrefsStore = {
      getItemAsync: async () => {
        throw new Error('nope');
      },
      setItemAsync: async () => {
        throw new Error('nope');
      },
    };
    expect(await loadDarkroomPrefs(broken)).toEqual(DEFAULT_DARKROOM_PREFS);
    await expect(saveDarkroomPrefs(DEFAULT_DARKROOM_PREFS, broken)).resolves.toBe(false);
  });

  test('daytime atmospheres pull the curtain, night goes straight in', () => {
    expect(curtainNeededForAtmosphere('morning_glow')).toBe(true);
    expect(curtainNeededForAtmosphere('sunny_afternoon')).toBe(true);
    expect(curtainNeededForAtmosphere('warm_lamp')).toBe(false);
    expect(curtainNeededForAtmosphere('rainy_night')).toBe(false);
  });

  test('safelight covers exposure/develop/rinse only, and only in ritual mode', () => {
    for (const step of ['exposure', 'develop', 'rinse'] as const) {
      expect(ritualLightForStep(step, 'ritual', true)).toEqual({
        safetyLightOn: true,
        warmLight: false,
        curtainClosed: true,
        liquidMode: step === 'rinse' ? 'rinse' : 'developer',
        liquidAgitation: step === 'develop' ? 1 : step === 'rinse' ? 0.85 : 0.18,
      });
      // Switch off: warm light instead, curtain still closed, lamp witness off.
      expect(ritualLightForStep(step, 'ritual', false)).toEqual({
        safetyLightOn: false,
        warmLight: true,
        curtainClosed: true,
        liquidMode: step === 'rinse' ? 'rinse' : 'developer',
        liquidAgitation: step === 'develop' ? 1 : step === 'rinse' ? 0.85 : 0.18,
      });
    }
    expect(ritualLightForStep('source', 'ritual', true).curtainClosed).toBe(false);
    expect(ritualLightForStep('hang', 'ritual', true)).toEqual({
      safetyLightOn: false,
      warmLight: false,
      curtainClosed: false,
      liquidMode: 'developer',
      liquidAgitation: 0.18,
    });
    expect(ritualLightForStep('develop', 'quick', true)).toEqual({
      safetyLightOn: false,
      warmLight: false,
      curtainClosed: false,
      liquidMode: 'developer',
      liquidAgitation: 0.18,
    });
  });

  test('brightness bake page applies the factor on a canvas and reports back', () => {
    const html = brightnessBakeHtml('brighter');
    expect(html).toContain('brightness(1.18)');
    expect(html).toContain('ReactNativeWebView');
    expect(brightnessBakeHtml('darker')).toContain('brightness(0.82)');
    expect(parseBrightnessBakeMessage('{"ok":true,"dataUrl":"data:image/jpeg;base64,AA=="}')).toEqual({
      ok: true,
      dataUrl: 'data:image/jpeg;base64,AA==',
    });
    expect(parseBrightnessBakeMessage('{"ok":false,"message":"x"}')).toEqual({
      ok: false,
      message: 'x',
    });
    expect(parseBrightnessBakeMessage('garbage').ok).toBe(false);
    expect(Array.from(decodeBase64ToBytes('AAEC'))).toEqual([0, 1, 2]);
  });

  test('sheet + room wiring: ritual copy, switch, curtain, nightlight, quick mode', () => {
    const sheet = readMobile('src/components/DarkroomPrintSheet.tsx');
    const ritual = readMobile('src/room/darkroomRitual.ts');
    for (const copy of [
      '把胶片放进显影罐',
      '显影中…',
      '选明暗',
      '安全灯',
      '快速冲印',
      '过一遍药水，再冲洗干净',
      '跳过',
    ]) {
      expect(sheet).toContain(copy);
    }
    for (const copy of ['亮一点', '正好', '暗一点']) {
      expect(ritual).toContain(copy);
    }
    expect(sheet).toContain('BRIGHTNESS_CHOICES');
    expect(sheet).toContain('loadDarkroomPrefs');
    expect(sheet).toContain('createSerializedDarkroomPrefsSaver');
    expect(sheet).toContain('onRitualLightChange');
    const room = readMobile('app/room.tsx');
    expect(room).toContain('safetyLightOn');
    expect(room).toContain('curtain');
    expect(room).toContain('onRitualLightChange');
  });

  test('copy guard: no retired darkroom jargon anywhere in the flow', () => {
    const banned = ['停显', '稳定', '定影', '水洗', '试条', '影调'];
    for (const rel of [
      'src/components/DarkroomPrintSheet.tsx',
      'src/room/darkroomFlow.ts',
      'src/room/darkroomRitual.ts',
      'src/room/darkroomBrightness.ts',
      'src/state/darkroomSession.ts',
      'app/room.tsx',
    ]) {
      const src = readMobile(rel);
      for (const word of banned) {
        expect(src).not.toContain(word);
      }
    }
  });
});


describe('darkroom ritual review fixes (PR #30)', () => {
  test('prefs load never flips mode/safelight mid-flow; deferred to next open', () => {
    const loaded = { mode: 'quick', safetyLightOn: false } as const;
    expect(resolveLoadedDarkroomPrefs(loaded, false, false)).toEqual({
      apply: loaded,
      defer: null,
    });
    // Flow already started: keep current, remember loaded for next open.
    expect(resolveLoadedDarkroomPrefs(loaded, true, false)).toEqual({
      apply: null,
      defer: loaded,
    });
    // User already chose in this session: their choice wins outright.
    expect(resolveLoadedDarkroomPrefs(loaded, false, true)).toEqual({
      apply: null,
      defer: null,
    });
    expect(resolveLoadedDarkroomPrefs(loaded, true, true)).toEqual({
      apply: null,
      defer: null,
    });
  });

  test('a step outside the current mode order still advances (never stuck)', () => {
    expect(nextDarkroomStep('canister', 'quick')).toBe('brightness');
    expect(nextDarkroomStep('preview', 'quick')).toBe('canister');
    expect(nextDarkroomStep('rinse', 'quick')).toBe('hang');
  });

  test('prefs saves are serialized: rapid toggles cannot land out of order', async () => {
    const writes: string[] = [];
    let releaseFirst: () => void = () => {};
    const store: DarkroomPrefsStore = {
      getItemAsync: async () => null,
      setItemAsync: (key, value) => {
        writes.push(value);
        if (writes.length === 1) {
          return new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
        }
        return Promise.resolve();
      },
    };
    const saver = createSerializedDarkroomPrefsSaver(store);
    const first = saver.save({ mode: 'quick', safetyLightOn: true });
    const second = saver.save({ mode: 'ritual', safetyLightOn: false });
    // Second write must wait for the first, however fast it would be.
    await Promise.resolve();
    expect(writes).toHaveLength(1);
    releaseFirst();
    await expect(first).resolves.toEqual({ ok: true, latest: false });
    await expect(second).resolves.toEqual({ ok: true, latest: true });
    expect(writes.map((w) => JSON.parse(w).mode)).toEqual(['quick', 'ritual']);
    const broken = createSerializedDarkroomPrefsSaver({
      getItemAsync: async () => null,
      setItemAsync: async () => {
        throw new Error('nope');
      },
    });
    await expect(broken.save(DEFAULT_DARKROOM_PREFS)).resolves.toEqual({
      ok: false,
      latest: true,
    });
  });

  test('commit status copy matches mode and safelight switch', () => {
    expect(commitStatusMessage('ritual', true)).toContain('安全灯');
    expect(commitStatusMessage('ritual', false)).not.toContain('安全灯');
    expect(commitStatusMessage('ritual', false)).toContain('暖光');
    expect(commitStatusMessage('quick', true)).not.toContain('安全灯');
    expect(commitStatusMessage('quick', false)).not.toContain('安全灯');
  });

  test('safelight hint only claims the countertop once the light is on it', () => {
    for (const step of ['canister', 'brightness'] as const) {
      // Future tense only: not yet covering the countertop.
      expect(safelightHint(step, true)).not.toBe('暖红光罩着台面');
      expect(safelightHint(step, true)).toContain('曝光时');
    }
    expect(safelightHint('exposure', true)).toContain('罩着台面');
    expect(safelightHint('develop', false)).toContain('暖光');
    expect(safelightHint('canister', false)).toContain('曝光时');
  });

  test('bake page feature-detects canvas filter instead of faking success', () => {
    const html = brightnessBakeHtml('brighter');
    expect(html).toContain('ctx.filter');
    expect(html).toContain('filter unsupported');
  });

  test('sheet wiring: hold cleanup, bake cancel, save failure, paper card layers', () => {
    const sheet = readMobile('src/components/DarkroomPrintSheet.tsx');
    // Canister hold interval is cleared with the other ritual timers and
    // progress is step-guarded, so 换一张/close cannot be dragged back.
    const clearBlock = sheet.slice(
      sheet.indexOf('const clearRitualTimers'),
      sheet.indexOf('const resetRitual'),
    );
    expect(clearBlock).toContain('canisterHoldRef');
    expect(sheet).toContain("stepRef.current !== 'canister'");
    expect(sheet).toContain('goToSource');
    // Closing mid-bake cancels pending bake + cache; reopening can bake again.
    expect(sheet).toContain('cancelBake');
    expect(sheet).toContain('bakeGenerationRef');
    expect(sheet).toContain('AbortController');
    expect(sheet).toContain('onError');
    // Prefs: load race guard + serialized save with honest failure copy.
    expect(sheet).toContain('resolveLoadedDarkroomPrefs');
    expect(sheet).toContain('pendingLoadedPrefsRef');
    expect(sheet).toContain('createSerializedDarkroomPrefsSaver');
    expect(sheet).toContain('没能记住');
    expect(sheet).not.toContain('void saveDarkroomPrefs');
    // Brightness is local per-ritual state, default 正好, skip accelerates.
    expect(sheet).toContain("useState<BrightnessChoice>('normal')");
    expect(sheet).not.toContain('updatePrefs({ brightness');
    expect(sheet).toContain('skipBrightness');
    // Full-wall removal leaves a real retry (label matches the action)
    // and quick develop shows the status line too.
    const fullBlock = sheet.slice(
      sheet.indexOf("result.status === 'full_requires_choice'"),
      sheet.indexOf("result.status === 'full_requires_choice'") + 300,
    );
    expect(fullBlock).toContain('setCommitFailed(true)');
    const developBlock = sheet.slice(
      sheet.indexOf("step === 'develop' ? ("),
      sheet.indexOf("step === 'rinse' ? ("),
    );
    expect(developBlock).toContain('statusMessage');
    // AGENTS redline #1: shadow outer, overflow-hidden inner.
    expect(sheet).toContain('paperCardInner');
    const paperStyle = sheet.slice(
      sheet.indexOf('paperCard: {'),
      sheet.indexOf('paperCardInner: {'),
    );
    expect(paperStyle).toContain('shadowColor');
    expect(paperStyle).not.toContain("overflow: 'hidden'");
  });
});

export {};
