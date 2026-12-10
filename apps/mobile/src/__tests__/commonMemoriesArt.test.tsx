import { render } from '@testing-library/react-native';
import { processColor, StyleSheet } from 'react-native';

import { CommonMemoriesArt } from '@/components/Illustrations';
import { ThemeProvider } from '@/theme/ThemeContext';

type TestNode = {
  type?: string;
  props?: Record<string, unknown>;
  children?: unknown[];
};

/** Walk a rendered host tree, collecting every node. */
const allNodes = (root: unknown): TestNode[] => {
  const out: TestNode[] = [];
  const walk = (n: unknown): void => {
    if (!n || typeof n !== 'object') return;
    const rec = n as TestNode;
    out.push(rec);
    if (Array.isArray(rec.children)) rec.children.forEach(walk);
  };
  walk(root);
  return out;
};

/** Flattened style of one node ({} when absent). */
const flatStyle = (node: TestNode | undefined): Record<string, unknown> =>
  (StyleSheet.flatten(node?.props?.style as never) as Record<string, unknown>) ?? {};

/** Every backgroundColor in the rendered tree. */
const backgroundColors = (root: unknown): unknown[] =>
  allNodes(root)
    .map((n) => flatStyle(n).backgroundColor)
    .filter((c) => c !== undefined);

/** The expo-linear-gradient host node (front card) and its colors prop. */
const frontGradientColors = (root: unknown): unknown => {
  const gradient = allNodes(root).find((n) => n.type === 'ViewManagerAdapter_ExpoLinearGradient');
  expect(gradient).toBeDefined();
  return gradient?.props?.colors;
};

const renderArt = async (mode: 'light' | 'dark') => {
  const view = await render(
    <ThemeProvider initialMode={mode}>
      <CommonMemoriesArt />
    </ThemeProvider>,
  );
  return view.toJSON();
};

describe('CommonMemoriesArt (issue 02, ui-polish-v3)', () => {
  it('light mode: uses the light paper palette, no dark browns', async () => {
    const tree = await renderArt('light');
    const colors = backgroundColors(tree);
    // 前卡渐变：暖纸白 → 暖奶油，不再是深棕渐变。
    // （LinearGradient 的 colors prop 在 Jest 下经 processColor 处理。）
    expect(frontGradientColors(tree)).toEqual([
      processColor('#FFFDF9'),
      processColor('#F6E7CE'),
    ]);
    // 后卡 / 中卡不再是深棕 / 深蓝。
    expect(colors).not.toContain('#352721');
    expect(colors).not.toContain('#28303B');
    // 浅色版三张卡面 + 太阳 + 线条。
    expect(colors).toContain('#E3CDA6');
    expect(colors).toContain('#F0E2C8');
    expect(colors).toContain('#D99B52');
    expect(colors).toContain('rgba(140, 83, 25, 0.55)');
    expect(colors).not.toContain('#E9B97F');
  });

  it('dark mode: keeps the original dark values', async () => {
    const tree = await renderArt('dark');
    const colors = backgroundColors(tree);
    expect(frontGradientColors(tree)).toEqual([
      processColor('#3A2D23'),
      processColor('#231C17'),
    ]);
    expect(colors).toContain('#352721');
    expect(colors).toContain('#28303B');
    expect(colors).toContain('#E9B97F');
    expect(colors).toContain('rgba(242, 235, 225, 0.55)');
    expect(colors).not.toContain('#E3CDA6');
    expect(colors).not.toContain('#F0E2C8');
    expect(colors).not.toContain('#D99B52');
  });
});
