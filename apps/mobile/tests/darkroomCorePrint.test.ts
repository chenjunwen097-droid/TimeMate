import { describe, expect, test } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';
import {
  darkroomStepAfterSource,
  darkroomStepOrder,
  nextDarkroomStep,
} from '../src/room/darkroomFlow';
import {
  commitStatusMessage,
  ritualLightForStep,
} from '../src/room/darkroomRitual';
import {
  DARKROOM_STAGE_TIMEOUT_MS,
  DarkroomStageTimeoutError,
  darkroomPrintFailureMessage,
  withDarkroomStageTimeout,
} from '../src/room/darkroomPrintErrors';

const readMobile = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

/**
 * Williams 真机卡死（2026-12-25 截图）：rinse 步已进入 commit
 * （「安全灯下正在冲印…」），上传链任一段挂住都没有超时，
 * 「跳过」在 developing 时直接 return，是死按钮。
 * 回退口径：只保留暗房冲印核心（选图/圈选/手电预览/显影/上墙/手记），
 * 暖灯/安全灯保留；入罐/选明暗/曝光/过药水仪式步删除。
 */
describe('darkroom core print rollback', () => {
  test('single core order for both stored modes; no ritual steps', () => {
    const core = ['source', 'circle', 'preview', 'develop', 'hang', 'note'];
    expect(darkroomStepOrder('ritual')).toEqual(core);
    expect(darkroomStepOrder('quick')).toEqual(core);
    for (let i = 0; i < core.length - 1; i += 1) {
      expect(nextDarkroomStep(core[i] as never, 'ritual')).toBe(core[i + 1]);
      expect(nextDarkroomStep(core[i] as never, 'quick')).toBe(core[i + 1]);
    }
    expect(nextDarkroomStep('note')).toBeNull();
  });

  test('legacy ritual steps advance into develop, never past the upload', () => {
    for (const step of ['canister', 'brightness', 'exposure', 'rinse'] as const) {
      expect(nextDarkroomStep(step, 'ritual')).toBe('develop');
      expect(nextDarkroomStep(step, 'quick')).toBe('develop');
    }
  });

  test('source routing is mode-independent: memory circles, album/camera preview', () => {
    expect(darkroomStepAfterSource('memory', 'quick')).toBe('circle');
    expect(darkroomStepAfterSource('upload', 'quick')).toBe('preview');
    expect(darkroomStepAfterSource('camera', 'ritual')).toBe('preview');
  });

  test('safelight/warm light covers develop in both stored modes', () => {
    for (const mode of ['ritual', 'quick'] as const) {
      expect(ritualLightForStep('develop', mode, true).safetyLightOn).toBe(true);
      expect(ritualLightForStep('develop', mode, false).warmLight).toBe(true);
      expect(ritualLightForStep('develop', mode, true).curtainClosed).toBe(true);
      expect(ritualLightForStep('hang', mode, true).safetyLightOn).toBe(false);
    }
    expect(commitStatusMessage('quick', true)).toBe('安全灯下正在冲印…');
    expect(commitStatusMessage('quick', false)).toBe('暖光下正在冲印…');
  });

  test('sheet has no ritual branches or dead skip while committing', () => {
    const sheet = readMobile('src/components/DarkroomPrintSheet.tsx');
    expect(sheet).not.toContain("step === 'rinse'");
    expect(sheet).not.toContain("step === 'canister'");
    expect(sheet).not.toContain("step === 'brightness'");
    expect(sheet).not.toContain("step === 'exposure'");
    expect(sheet).not.toContain('过一遍药水，再冲洗干净');
    expect(sheet).not.toContain('慢慢冲印');
    // Commit in flight: button must say so and be disabled, not a 跳过
    // whose handler early-returns.
    expect(sheet).toContain("label={developing ? '正在冲印上墙…' : '跳过'}");
  });

  test('provider bounds every commit stage with a timeout', () => {
    const provider = readMobile('src/providers/RoomProvider.tsx');
    for (const stage of ['read', 'presign', 'upload', 'write_wall']) {
      expect(provider).toContain(`withDarkroomStageTimeout('${stage}'`);
    }
  });
});

describe('darkroom stage timeout', () => {
  test('every stage has a finite budget', () => {
    for (const stage of ['read', 'presign', 'upload', 'write_wall'] as const) {
      expect(DARKROOM_STAGE_TIMEOUT_MS[stage]).toBeGreaterThan(0);
      expect(DARKROOM_STAGE_TIMEOUT_MS[stage]).toBeLessThanOrEqual(90000);
    }
  });

  test('a hung stage rejects with a stage timeout and aborts the signal', async () => {
    let aborted = false;
    const hung = withDarkroomStageTimeout(
      'upload',
      (signal) =>
        new Promise<never>(() => {
          signal.addEventListener('abort', () => {
            aborted = true;
          });
        }),
      20,
    );
    await expect(hung).rejects.toBeInstanceOf(DarkroomStageTimeoutError);
    expect(aborted).toBe(true);
  });

  test('a stage that settles in time resolves untouched', async () => {
    await expect(
      withDarkroomStageTimeout('read', async () => 'ok', 1000),
    ).resolves.toBe('ok');
    await expect(
      withDarkroomStageTimeout(
        'read',
        async () => {
          throw new Error('boom');
        },
        1000,
      ),
    ).rejects.toThrow('boom');
  });

  test('timeout copy names the stage and says retry, draft kept', () => {
    expect(darkroomPrintFailureMessage('upload', 'timeout')).toContain('上传/超时');
    expect(darkroomPrintFailureMessage('upload', 'timeout')).toContain('重试');
    expect(darkroomPrintFailureMessage('write_wall', 'timeout')).toContain('草稿已保留');
  });
});

describe('GLB file-size budget (texture budget unchanged)', () => {
  test('spec/AGENTS allow 15MB+ GLBs up to 20MiB; 200MiB texture cap stays', () => {
    const spec = readFileSync(join(__dirname, '..', '..', '..', 'spec.md'), 'utf8');
    const agents = readFileSync(join(__dirname, '..', '..', '..', 'AGENTS.md'), 'utf8');
    expect(spec).not.toContain('体积 `≤ 10 MB`');
    expect(spec).toContain('20 MiB');
    expect(spec).toContain('总纹理显存预算 `≤ 200 MiB`');
    expect(agents).toContain('20 MiB');
    expect(agents).toContain('≤ 200 MiB` texture budget');
  });
});
