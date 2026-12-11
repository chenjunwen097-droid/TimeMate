/// <reference types="node" />
/**
 * doll-light-v5 fixup（Williams「都处理」）：
 * 1. 入睡/失联爱心峰值亮度与全板态一致（纯滑条+统一呼吸），
 *    只保留光晕范围大小差异；
 * 2. 想念双脉总时长 8s 整（0.9s 双脉、保持至 6s、6–8s 融回），
 *    事件结束不再叠加 2s 交叉淡出；
 * 3. 孤儿 GlowingHeart/glowingHeart 已删除；
 * 4. 爱心核心不透明度提高，深浅同色观感拉近（羽化保留）。
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render } from '@testing-library/react-native';
import { useSharedValue } from 'react-native-reanimated';

import {
  DollBigHeart,
  dollHeartTransitionMs,
  missPulseGainAt,
} from '@/doll/DollBigHeart';
import { DOLL_MISS_EVENT_DURATION_MS, type DollPresenceState } from '@/doll/protocol';

function flattenStyle(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(flattenStyle));
  }
  return (style ?? {}) as Record<string, unknown>;
}

function HeartHarness({ state, color }: { state: DollPresenceState; color: string }) {
  const breath = useSharedValue(1);
  const missProgress = useSharedValue(-1);
  const brightness = useSharedValue(1);
  const patProgress = useSharedValue(-1);
  return (
    <DollBigHeart
      state={state}
      color={color}
      breath={breath}
      missProgress={missProgress}
      brightness={brightness}
      patProgress={patProgress}
    />
  );
}

describe('v5 fixup', () => {
  it('入睡/失联峰值亮度=全板态（心体与散光都不乘范围系数）', async () => {
    const opacities: Record<string, { body: number; scatter: number }> = {};
    for (const [state, color] of [
      ['home', '#FFB067'],
      ['sleep', '#FFB067'],
      ['lost', '#585858'],
    ] as const) {
      const view = await render(<HeartHarness state={state} color={color} />);
      opacities[state] = {
        body: flattenStyle(view.getByTestId('heart-body').props.style)
          .opacity as number,
        scatter: flattenStyle(view.getByTestId('heart-scatter-2').props.style)
          .opacity as number,
      };
    }
    expect(opacities.sleep.body).toBeCloseTo(opacities.home.body, 6);
    expect(opacities.lost.body).toBeCloseTo(opacities.home.body, 6);
    expect(opacities.sleep.scatter).toBeCloseTo(opacities.home.scatter, 6);
    expect(opacities.lost.scatter).toBeCloseTo(opacities.home.scatter, 6);
    // 范围大小差异保留：源码以尺寸系数收窄光晕而非压亮度。
    const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');
    expect(heart).not.toMatch(/rangeBodyFactorFor|rangeScatterFactorFor/);
    expect(heart).toMatch(/rangeScatterSizeFor/);
  });

  it('想念双脉 8s 整：0.9s 双脉、保持至 6s、6–8s 融回、无叠加淡出', () => {
    expect(DOLL_MISS_EVENT_DURATION_MS).toBe(8000);
    const peak1 = missPulseGainAt(150);
    const valley = missPulseGainAt(425);
    const peak2 = missPulseGainAt(725);
    expect(peak1).toBeGreaterThan(0.9);
    expect(peak2).toBeGreaterThan(0.9);
    expect(valley).toBeLessThan(peak1);
    expect(valley).toBeLessThan(peak2);
    expect(missPulseGainAt(4000)).toBeCloseTo(0.45, 6);
    expect(missPulseGainAt(6000)).toBeCloseTo(0.45, 6);
    expect(missPulseGainAt(7000)).toBeLessThan(0.45);
    expect(missPulseGainAt(8000)).toBeCloseTo(0.15, 6);
    // 事件结束切回原状态不再叠加交叉淡出，总时长=8s。
    expect(dollHeartTransitionMs('miss', 'home')).toBe(0);
    expect(DOLL_MISS_EVENT_DURATION_MS + dollHeartTransitionMs('miss', 'home')).toBe(8000);
  });

  it('孤儿 GlowingHeart/glowingHeart 已删除且无引用', () => {
    expect(existsSync(join(__dirname, '../components/doll/GlowingHeart.tsx'))).toBe(false);
    expect(existsSync(join(__dirname, '../components/doll/glowingHeart.ts'))).toBe(false);
  });

  it('爱心核心高不透明、少混白，深浅同色观感拉近且羽化保留', () => {
    const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');
    // 核心混白从 0.55 降到 0.28（浅色不再发白发淡）。
    expect(heart).toMatch(/mixColor\(color, '#FFF3E0', 0\.28\)/);
    // 心体基础不透明度 0.55 起（原 0.3 起，深浅都被底色稀释）。
    expect(heart).toMatch(/0\.55 \+ 0\.45 \* gain \* brightness\.value/);
    // 主色区不透明范围扩大：60% 处仍 ≥0.92、78% 处 ≥0.7，末端羽化到 0。
    expect(heart).toMatch(/offset="60%"[^>]*stopOpacity=\{0\.92\}/);
    expect(heart).toMatch(/offset="78%"[^>]*stopOpacity=\{0\.7\}/);
    expect(heart).toMatch(/offset="100%"[^>]*stopOpacity=\{0\}/);
  });
});
