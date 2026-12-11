/// <reference types="node" />
/**
 * capsule-sea-v6 票03+04：纵深海景 + 胶囊资产即瓶。
 * 源码断言（资产/降级路径/无瓶颈）+ 瓶体渲染断言（光晕/触控/标签）。
 */
import { render } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StyleSheet } from 'react-native';

import { CapsuleBottleView } from '@/components/emotion/CapsuleBottleView';
import type { CapsuleBottle } from '@/components/emotion/capsuleSea';

const read = (rel: string) => readFileSync(join(__dirname, rel), 'utf8');
const bottleView = read('../components/emotion/CapsuleBottleView.tsx');
const background = read('../components/emotion/CapsuleSeaBackground.tsx');
const screen = read('../app/emotion/capsule.tsx');
const sea = read('../components/emotion/capsuleSea.ts');

function bottle(overrides: Partial<CapsuleBottle> = {}): CapsuleBottle {
  return {
    id: 'b1',
    sourceId: 'capsule-1',
    sender: 'partner',
    senderName: '林屿',
    durationSeconds: 42,
    createdAt: new Date().toISOString(),
    dateLabel: '12月11日 15:00',
    opened: false,
    listened: false,
    archived: false,
    demo: false,
    audioUri: null,
    body: '正文',
    ...overrides,
  };
}

describe('票04 瓶体换胶囊资产', () => {
  it('用 artifact-capsule 深浅资产、normal 渲染，删 CSS 瓶颈软木塞', () => {
    expect(bottleView).toContain('artifact-capsule-dark.png');
    expect(bottleView).toContain('artifact-capsule-light.png');
    expect(bottleView).not.toContain('cork');
    expect(bottleView).not.toContain('neck');
    expect(bottleView).not.toContain('lighten');
    expect(bottleView).not.toContain('multiply');
    expect(bottleView).not.toContain('screen');
  });

  it('状态色全删：capsuleSea 无雾蓝/雾绿/珊瑚色值', () => {
    for (const hex of ['#7C9FD6', '#5A82BD', '#6FCB9A', '#3D9174', '#E07A6B', '#CC6556']) {
      expect(sea).not.toContain(hex);
    }
  });

  it('未拆有光晕、已拆余烬火星；触控区 ≥44；标签不分听没听', async () => {
    const unopened = await render(
      <CapsuleBottleView bottle={bottle()} isDark layer="surface" onPress={() => undefined} />,
    );
    expect(unopened.getByTestId('capsule-glow')).toBeTruthy();
    const touch = StyleSheet.flatten(
      unopened.getByLabelText('林屿的情感胶囊，42秒，未拆封').props.style,
    );
    expect(Math.max(touch.minWidth ?? 0, touch.width ?? 0)).toBeGreaterThanOrEqual(44);
    expect(Math.max(touch.minHeight ?? 0, touch.height ?? 0)).toBeGreaterThanOrEqual(44);

    const opened = await render(
      <CapsuleBottleView
        bottle={bottle({ opened: true, listened: true })}
        isDark
        layer="shallows"
        onPress={() => undefined}
      />,
    );
    expect(opened.queryByTestId('capsule-glow')).toBeNull();
    expect(opened.getByTestId('capsule-ember')).toBeTruthy();
    expect(opened.getByLabelText('林屿的情感胶囊，42秒，已拆封')).toBeTruthy();
  });

  it('全景胶囊下方不外露时长标签（Williams 定，推近信息条才显示）', async () => {
    const view = await render(
      <CapsuleBottleView bottle={bottle()} isDark layer="surface" onPress={() => undefined} />,
    );
    expect(view.queryByText('00:42')).toBeNull();
  });

  it('海面胶囊有倒影涟漪，浅滩/海底没有', async () => {
    const surface = await render(
      <CapsuleBottleView bottle={bottle()} isDark layer="surface" onPress={() => undefined} />,
    );
    expect(surface.getByTestId('capsule-ripple')).toBeTruthy();
    const shallows = await render(
      <CapsuleBottleView bottle={bottle({ opened: true })} isDark layer="shallows" onPress={() => undefined} />,
    );
    expect(shallows.queryByTestId('capsule-ripple')).toBeNull();
  });
});

describe('票03 纵深海景与焦散波光', () => {
  it('背景：渐变过渡 + 焦散光纹两层错速，深暖金浅乳白香槟', () => {
    expect(background).toContain('caustics-far');
    expect(background).toContain('caustics-near');
    expect(background).toContain('LinearGradient');
    // 共享时钟驱动，不为每层开独立定时器
    expect(background).toContain('useCapsuleSeaClock');
    expect(background).not.toContain('setInterval');
  });

  it('降级路径：减少动态 / Jest / 失焦暂停 / 总数>20 关第二层光纹', () => {
    expect(background).toMatch(/isReduceMotionEnabled|prefers-reduced-motion/);
    expect(background).toContain('JEST_WORKER_ID');
    expect(screen).toMatch(/useFocusEffect|useOptionalFocusEffect/);
    expect(background).toContain('dense');
  });

  it('全屏连续海景：无分区标题/计数器、空态无框文案、访客欢迎瓶', () => {
    expect(screen).not.toContain('已拆未听');
    expect(screen).not.toContain('海面 · 新到');
    expect(screen).not.toContain('浅滩 · 近一周');
    expect(screen).not.toContain('海底归档');
    expect(screen).not.toContain('layerWatermark');
    expect(screen).not.toContain('SEA_QUOTAS[layer]');
    expect(screen).toContain('海面很静，风正吹向 TA 的方向');
    expect(screen).toContain('createWelcomeCapsule');
    expect(screen).toContain('capsule-sea-scene');
  });

  it('方向A：生成海景底图 cover 铺满海景区 + 气泡上升 + 海面闪烁动态层', () => {
    expect(background).toContain('sea-bg-dark.webp');
    expect(background).toContain('sea-bg-light.webp');
    expect(background).toContain('resizeMode="cover"');
    expect(background).toContain('sea-bubbles');
    expect(background).toContain('sea-sparkle');
    // 底图全屏连续铺满，标题/tab/封存钮悬浮叠加
    expect(screen).toMatch(/capsule-sea-scene[\s\S]{0,700}CapsuleSeaBackground/);
  });

  it('海底渲染 12 + 年轮册入口在海底', () => {
    expect(screen).toContain('splitSeabedForRender');
    expect(screen).toContain('年轮册');
  });
});
