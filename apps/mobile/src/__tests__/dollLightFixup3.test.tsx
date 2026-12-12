/// <reference types="node" />
/** 真机反馈修复批：超屏、状态跳变、圆环光效、胶囊未同步、爱心固定、轻拍150%。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { patBrightnessBoostAt } from '@/doll/DollBigHeart';

const light = readFileSync(join(__dirname, '../app/doll/light.tsx'), 'utf8');
const glowDot = readFileSync(join(__dirname, '../doll/DollGlowDot.tsx'), 'utf8');
const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');
const transport = readFileSync(join(__dirname, '../api/dollLight.ts'), 'utf8');
const home = readFileSync(join(__dirname, '../app/(tabs)/index.tsx'), 'utf8');

describe('真机反馈修复批', () => {
  it('灯语页按屏高弹性压缩爱心舞台', () => {
    expect(light).toMatch(/useWindowDimensions/);
    expect(light).toMatch(/heartStageSize/);
    expect(heart).toMatch(/size\?: number/);
  });

  it('轮询/心跳不覆盖本地未确认选中态', () => {
    expect(transport).toMatch(/dirtyFields\.has\('state'\)/);
    expect(transport).toMatch(/preserveDirty/);
  });

  it('8灯点双层光团无实心芯（共享 DollGlowDot）', () => {
    expect(light).toMatch(/DollGlowDot/);
    expect(light).not.toMatch(/stateDotGlowOuter/);
    expect(glowDot).toMatch(/radial-gradient/);
    expect(glowDot).toMatch(/amber-glow-soft\.png/);
  });

  it('首页胶囊跟随本机选中态与同一呼吸时钟', () => {
    expect(home).toMatch(/myMeta/);
    expect(home).toMatch(/DollGlowDot/);
    // 呼吸时钟单例在 DollGlowDot 内自取，与灯语页同相位。
    expect(glowDot).toMatch(/useDollBreathClock\(\)/);
  });

  it('大爱心呼吸缩放', () => {
    expect(heart).toMatch(/dollHeartBodyScaleAt\(gain\)/); // 小熊式：心体基本不动
    expect(heart).toMatch(/dollHeartGlowScaleAt\(gain\)/); // 光晕胀缩扩散
  });

  it('轻拍亮度冲到150%再回落', () => {
    expect(patBrightnessBoostAt(-1)).toBe(1);
    expect(patBrightnessBoostAt(0.5)).toBeCloseTo(1.5);
    expect(patBrightnessBoostAt(1)).toBeCloseTo(1);
  });
});
