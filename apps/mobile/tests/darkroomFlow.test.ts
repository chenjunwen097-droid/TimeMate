import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  circlePickIndex,
  circleStripCenters,
  darkroomPanelRatio,
  darkroomStepAfterSource,
  nextDarkroomStep,
  type DarkroomFlowStep,
} from '../src/room/darkroomFlow';
import { resolveRoomNodeAction } from '../src/room/bridgeProtocol';

const readMobile = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

describe('darkroom flow skeleton (#24 T3)', () => {
  test('panel is half height, big-picture steps rise to 80%', () => {
    expect(darkroomPanelRatio('source')).toBeGreaterThanOrEqual(0.55);
    expect(darkroomPanelRatio('source')).toBeLessThanOrEqual(0.62);
    expect(darkroomPanelRatio('circle')).toBe(0.8);
    expect(darkroomPanelRatio('preview')).toBe(0.8);
    expect(darkroomPanelRatio('hang')).toBeLessThanOrEqual(0.62);
    expect(darkroomPanelRatio('note')).toBeLessThanOrEqual(0.62);
  });

  test('circle step only for common memories; album/camera go straight to preview', () => {
    expect(darkroomStepAfterSource('memory')).toBe('circle');
    expect(darkroomStepAfterSource('upload')).toBe('preview');
    expect(darkroomStepAfterSource('camera')).toBe('preview');
  });

  test('step order: ritual steps slot in before hang, skips keep order', () => {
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
      expect(nextDarkroomStep(order[i])).toBe(order[i + 1]);
    }
    expect(nextDarkroomStep('note')).toBeNull();
  });

  test('red-pen circle picks the memory under the drawn loop center', () => {
    // Three thumbs laid out in a row, centers at x=60/180/300, y=60.
    const centers = [
      { x: 60, y: 60 },
      { x: 180, y: 60 },
      { x: 300, y: 60 },
    ];
    const loopAroundSecond = [
      { x: 130, y: 20 },
      { x: 230, y: 20 },
      { x: 230, y: 100 },
      { x: 130, y: 100 },
      { x: 130, y: 20 },
    ];
    expect(circlePickIndex(loopAroundSecond, centers)).toBe(1);
    // A tiny tap / scribble far from every thumb picks nothing.
    expect(circlePickIndex([{ x: 500, y: 300 }], centers)).toBeNull();
    expect(circlePickIndex([], centers)).toBeNull();
  });

  test('strip centers match the laid-out thumbs', () => {
    const centers = circleStripCenters(340, 2);
    expect(centers).toHaveLength(2);
    expect(centers[0].x).toBeLessThan(170);
    expect(centers[1].x).toBeGreaterThan(170);
    expect(circleStripCenters(0, 2)).toEqual([]);
  });

  test('desk film canister no longer opens the darkroom; diary/lamp/vinyl unchanged', () => {
    for (const name of ['TM_Hit_05', 'Hero_FilmCanister_Mesh', 'Hero_AI05_FilmCanister']) {
      const act = resolveRoomNodeAction([name]);
      expect(act?.action).not.toBe('open_darkroom');
      expect(act).toMatchObject({ action: 'focus_station', stationId: 'desk' });
    }
    expect(resolveRoomNodeAction(['Diary_Cover'])).toMatchObject({
      action: 'focus_station',
      stationId: 'desk',
    });
    expect(resolveRoomNodeAction(['TM_Hit_02'])?.action).toBe('warm_lamp');
    expect(resolveRoomNodeAction(['TM_Hit_03'])?.action).toBe('cycle_atmosphere');
    expect(resolveRoomNodeAction(['Hero_VinylPlayer'])?.action).toBe('cycle_atmosphere');
  });

  test('camera tap carries the take-a-photo intent, other countertop taps do not', () => {
    for (const name of ['LIB04_VintageCamera_Mesh', 'Darkroom_Camera_Body']) {
      expect(resolveRoomNodeAction([name])).toMatchObject({
        action: 'open_darkroom',
        stationId: 'photowall',
        darkroomIntent: 'camera',
      });
    }
    for (const name of ['Darkroom_PhotoBox1', 'Darkroom_NightlightBase', 'Deco_TwineGarlands']) {
      const act = resolveRoomNodeAction([name]);
      expect(act).toMatchObject({ action: 'open_darkroom', stationId: 'photowall' });
      expect(act?.darkroomIntent).toBeUndefined();
    }
  });

  test('sheet + room wiring: camera source, circle, hang, note, human copy', () => {
    const sheet = readMobile('src/components/DarkroomPrintSheet.tsx');
    expect(sheet).toContain('现拍一张');
    expect(sheet).toContain('launchCameraAsync');
    expect(sheet).toContain('requestCameraPermissionsAsync');
    expect(sheet).toContain('照片排成一排，圈出想冲的');
    expect(sheet).toContain('跳过圈选');
    expect(sheet).toContain('翻背面写手记');
    expect(sheet).toContain('darkroomPanelRatio');
    const room = readMobile('app/room.tsx');
    expect(room).toContain('挂好了');
    expect(room).not.toContain('已冲印上墙');
    // Desk station no longer offers the darkroom button.
    const deskBlock = room.slice(room.indexOf("stationId === 'desk'"), room.indexOf("stationId === 'bookshelf'"));
    expect(deskBlock).not.toContain('暗房冲印');
    expect(deskBlock).toContain('书桌暖灯共鸣');
  });

  test('no hooks after the closed-sheet early return (open must not crash)', () => {
    const sheet = readMobile('src/components/DarkroomPrintSheet.tsx');
    const earlyReturn = sheet.indexOf('if (!visible) return null;');
    expect(earlyReturn).toBeGreaterThan(0);
    const after = sheet.slice(earlyReturn);
    for (const hook of ['useState(', 'useEffect(', 'useRef(', 'useCallback(', 'useMemo(', 'useReducer(', 'useSharedValue(', 'useAnimatedStyle(']) {
      expect(after).not.toContain(hook);
    }
  });

  test('copy guard: no jargon or retired names in darkroom surfaces', () => {
    const banned = [
      '显影冲印胶片',
      '冲印新相纸',
      '翻看晾片手记',
      '接触印样',
      '扫描反相',
      '试条',
      '影调',
      '停显',
      '稳定',
      '定影',
      '水洗',
      '已冲印上墙',
    ];
    for (const rel of [
      'src/components/DarkroomPrintSheet.tsx',
      'app/room.tsx',
      'src/room/bridgeProtocol.ts',
      'src/room/darkroomFlow.ts',
    ]) {
      const src = readMobile(rel);
      for (const word of banned) {
        expect(src).not.toContain(word);
      }
    }
  });
});

export {};
