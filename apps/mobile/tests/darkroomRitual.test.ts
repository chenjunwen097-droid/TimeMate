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
  curtainNeededForAtmosphere,
  developProgressAfterDrag,
  loadDarkroomPrefs,
  parseDarkroomPrefs,
  quickAnimationTotalMs,
  ritualAnimationTotalMs,
  ritualLightForStep,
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
    expect(DEFAULT_DARKROOM_PREFS.brightness).toBe('normal');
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
    const prefs = { mode: 'quick', safetyLightOn: false, brightness: 'darker' } as const;
    expect(parseDarkroomPrefs(serializeDarkroomPrefs(prefs))).toEqual(prefs);
    expect(parseDarkroomPrefs(null)).toEqual(DEFAULT_DARKROOM_PREFS);
    expect(parseDarkroomPrefs('not json')).toEqual(DEFAULT_DARKROOM_PREFS);
    expect(parseDarkroomPrefs('{"mode":"weird","safetyLightOn":"yes"}')).toEqual(
      DEFAULT_DARKROOM_PREFS,
    );
  });

  test('mode and safelight choices are remembered across opens', async () => {
    const { store, data } = fakeStore();
    expect(await loadDarkroomPrefs(store)).toEqual(DEFAULT_DARKROOM_PREFS);
    await saveDarkroomPrefs({ mode: 'quick', safetyLightOn: false, brightness: 'brighter' }, store);
    expect(data[DARKROOM_PREFS_KEY]).toBeTruthy();
    expect(await loadDarkroomPrefs(store)).toEqual({
      mode: 'quick',
      safetyLightOn: false,
      brightness: 'brighter',
    });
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
      });
      // Switch off: warm light instead, curtain still closed, lamp witness off.
      expect(ritualLightForStep(step, 'ritual', false)).toEqual({
        safetyLightOn: false,
        warmLight: true,
        curtainClosed: true,
      });
    }
    expect(ritualLightForStep('source', 'ritual', true).curtainClosed).toBe(false);
    expect(ritualLightForStep('hang', 'ritual', true)).toEqual({
      safetyLightOn: false,
      warmLight: false,
      curtainClosed: false,
    });
    expect(ritualLightForStep('develop', 'quick', true)).toEqual({
      safetyLightOn: false,
      warmLight: false,
      curtainClosed: false,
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
    expect(sheet).toContain('saveDarkroomPrefs');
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

export {};
