/// <reference types="node" />
/**
 * 想念呼吸（Williams 拍板「呼吸打底加双脉叠加」，仅 App 预览层）：
 * 想念事件期间大爱心/想念卡灯点/首页胶囊灯点在全站同步呼吸时钟
 * 打底之上叠加双脉——呼吸相位继续推进、双脉叠加不重置时钟且
 * 仍可辨识、约 8s 融回原状态且相位连续。守夜无光、未触发静态
 * 预览、不带呼吸参数的纯双脉波形（说明书/固件口径）不变。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  breathGainAt,
  dollHeartGainAt,
  missPulseGainAt,
} from '@/doll/DollBigHeart';
import { dollGlowGainAt } from '@/doll/DollGlowDot';

const BREATH_PHASES = [0, 0.25, 0.5, 0.75, 1] as const;

describe('想念呼吸打底：相位推进 / 双脉可辨识 / 融回连续', () => {
  it('呼吸相位在想念期间继续推进：同一事件时刻增益随呼吸相位单调上升', () => {
    // 双脉峰/谷、保持段、融回段都要能看见呼吸起伏（旧实现与相位无关）。
    for (const elapsedMs of [150, 425, 725, 4000, 7000]) {
      const gains = BREATH_PHASES.map((breath01) =>
        missPulseGainAt(elapsedMs, breath01),
      );
      for (let i = 1; i < gains.length; i += 1) {
        expect(gains[i]).toBeGreaterThan(gains[i - 1]);
      }
    }
    // 保持段呼吸振幅明显可见（旧实现恒 0.45 平线）。
    const sustainSwing =
      missPulseGainAt(4000, 1) - missPulseGainAt(4000, 0);
    expect(sustainSwing).toBeGreaterThan(0.4);
  });

  it('双脉叠加仍可辨识：任意呼吸相位下双峰都明显高于脉间谷值', () => {
    for (const breath01 of BREATH_PHASES) {
      const peak1 = missPulseGainAt(150, breath01);
      const valley = missPulseGainAt(425, breath01);
      const peak2 = missPulseGainAt(725, breath01);
      expect(peak1).toBeGreaterThan(0.9);
      expect(peak2).toBeGreaterThan(0.9);
      expect(peak1 - valley).toBeGreaterThan(0.25);
      expect(peak2 - valley).toBeGreaterThan(0.25);
    }
  });

  it('双脉叠加不重置时钟：事件起止增益都等于当时呼吸增益，无跳变', () => {
    for (const breath01 of BREATH_PHASES) {
      expect(missPulseGainAt(0, breath01)).toBeCloseTo(
        breathGainAt(breath01),
        6,
      );
      expect(missPulseGainAt(8000, breath01)).toBeCloseTo(
        breathGainAt(breath01),
        6,
      );
      // 结束前一瞬已基本融回呼吸增益，切回原状态不跳亮/跳暗。
      expect(
        Math.abs(missPulseGainAt(7990, breath01) - breathGainAt(breath01)),
      ).toBeLessThan(0.01);
    }
  });

  it('事件结束回到原状态相位连续：想念末增益 = 原状态同相位增益', () => {
    for (const breath01 of BREATH_PHASES) {
      expect(dollHeartGainAt('miss', breath01, 1)).toBeCloseTo(
        dollHeartGainAt('home', breath01, -1),
        6,
      );
      expect(dollGlowGainAt('miss', breath01, 1)).toBeCloseTo(
        dollGlowGainAt('home', breath01, -1),
        6,
      );
    }
    // 6–8s 融回：呼吸振幅从保持段的压缩态展开回全幅。
    const sustainSwing =
      missPulseGainAt(4000, 1) - missPulseGainAt(4000, 0);
    const meltSwing = missPulseGainAt(7000, 1) - missPulseGainAt(7000, 0);
    expect(meltSwing).toBeGreaterThan(sustainSwing);
  });

  it('大爱心与灯点（想念卡/首页胶囊）共用同一叠加增益、同相位', () => {
    for (const breath01 of BREATH_PHASES) {
      for (const missProgress01 of [0.02, 0.05, 0.5, 0.9]) {
        expect(dollGlowGainAt('miss', breath01, missProgress01)).toBeCloseTo(
          dollHeartGainAt('miss', breath01, missProgress01),
          6,
        );
      }
    }
  });

  it('既有语义不变：守夜无光、未触发静态预览、纯双脉波形（固件口径）', () => {
    expect(dollHeartGainAt('dnd', 1, 0.1)).toBe(0);
    expect(dollGlowGainAt('dnd', 1, 0.1)).toBe(0);
    // 想念未触发（进度 -1）仍是静态预览，不保持选中语义不变。
    expect(dollHeartGainAt('miss', 1, -1)).toBeCloseTo(0.55, 6);
    expect(dollGlowGainAt('miss', 1, -1)).toBeCloseTo(0.55, 6);
    // 不带呼吸参数 = 说明书纯双脉波形，固件协议不变。
    expect(missPulseGainAt(4000)).toBeCloseTo(0.45, 6);
    expect(missPulseGainAt(8000)).toBeCloseTo(0.15, 6);
  });

  it('接线：想念启动不触碰呼吸时钟（灯语页/胶囊自管进度只动 missProgress）', () => {
    const light = readFileSync(
      join(__dirname, '../app/doll/light.tsx'),
      'utf8',
    );
    const startMiss = light.slice(
      light.indexOf('const startMissProgress'),
      light.indexOf('const startMissEvent'),
    );
    expect(startMiss).not.toMatch(/breath/);
    const glowDot = readFileSync(
      join(__dirname, '../doll/DollGlowDot.tsx'),
      'utf8',
    );
    // 灯点增益把呼吸相位传进双脉叠加，而不是只传事件进度。
    const overlayCall =
      /missPulseGainAt\(\s*missProgress01 \* DOLL_MISS_EVENT_DURATION_MS,\s*breath01/;
    expect(glowDot).toMatch(overlayCall);
    const heart = readFileSync(
      join(__dirname, '../doll/DollBigHeart.tsx'),
      'utf8',
    );
    expect(heart).toMatch(overlayCall);
  });
});
