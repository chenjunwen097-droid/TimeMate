import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { FloatingTabBar } from '@/components/FloatingTabBar';
import { ThemeProvider } from '@/theme/ThemeContext';

/**
 * UI v4 票03：TabBar 白线 + 蜂蜜金。
 *
 * 根因假设（diagnosing-bugs）：FloatingTabBar 的 GlassSurface 用
 * absoluteFill 但未传 fillHeight、children 为 null，描边渐变层与内层
 * 都没有 flex/高度，整层药丸玻璃塌成约 2px 的镜面描边横线
 * （深色顶部白线 / 浅色白条），且药丸底色根本没有渲染出来。
 * Jest 不算布局，这里断言样式链：外层 absoluteFill（确定高度）→
 * 描边层 flex:1 → 内层 flex:1，链断任何一环都会复发塌陷。
 */

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

type TestNode = {
  type?: string;
  props?: Record<string, unknown>;
  children?: unknown[];
};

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

const flatStyle = (node: TestNode | undefined): Record<string, unknown> =>
  (StyleSheet.flatten(node?.props?.style as never) as Record<string, unknown>) ?? {};

const renderTabBar = async (mode: 'dark' | 'light') => {
  const screen = await render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider initialMode={mode}>
        <FloatingTabBar
          state={
            {
              index: 0,
              key: 'tab-state',
              routeNames: ['index', 'explore', 'messages', 'profile'],
              routes: [
                { key: 'index-1', name: 'index' },
                { key: 'explore-1', name: 'explore' },
                { key: 'messages-1', name: 'messages' },
                { key: 'profile-1', name: 'profile' },
              ],
              type: 'tab',
              stale: false,
              history: [],
            } as never
          }
          descriptors={{}}
          insets={{ top: 0, bottom: 0, left: 0, right: 0 }}
          emitter={{ emit: jest.fn(() => ({ defaultPrevented: false })) } as never}
          navigateToTab={jest.fn()}
        />
      </ThemeProvider>
    </SafeAreaProvider>,
  );
  // 触发 tabBar 测宽，选中胶囊（sliding pill）才会渲染。
  const layoutHost = screen.container
    .queryAll((instance) => typeof instance.props.onLayout === 'function')
    .at(0);
  expect(layoutHost).toBeDefined();
  await fireEvent(layoutHost as never, 'layout', {
    nativeEvent: { layout: { x: 0, y: 0, width: 358, height: 68 } },
  });
  return screen;
};

/** 镜面描边渐变层：locations [0, 0.38, 1] 的 LinearGradient。 */
const specularGradient = (tree: unknown): TestNode | undefined =>
  allNodes(tree).find(
    (n) =>
      n.type === 'ViewManagerAdapter_ExpoLinearGradient' &&
      JSON.stringify(n.props?.locations) === JSON.stringify([0, 0.38, 1]),
  );

/**
 * 选中胶囊渐变：colors 与规格 tabActive 三段一致的 LinearGradient。
 * 原生层把 hex 色转成 ARGB 整数下发，这里把规格 hex 同样换算后比对。
 */
const pillGradient = (tree: unknown, colors: string[]): TestNode | undefined => {
  const argb = colors.map((hex) => parseInt(`FF${hex.slice(1)}`, 16));
  return allNodes(tree).find(
    (n) =>
      n.type === 'ViewManagerAdapter_ExpoLinearGradient' &&
      JSON.stringify(n.props?.colors) === JSON.stringify(argb),
  );
};

describe('FloatingTabBar glass pill (ui-polish-v4 #03)', () => {
  it.each([
    {
      mode: 'dark' as const,
      containerBg: 'rgba(48, 35, 23, 0.80)',
      pillColors: ['#DDB579', '#DCB275', '#DBB071'],
      bloom: { shadowColor: '#F4C482', shadowOpacity: 0.3, shadowRadius: 14, elevation: 6 },
    },
    {
      mode: 'light' as const,
      // 规格：浅色容器 rgba(255,250,244,0.86)
      containerBg: 'rgba(255, 250, 244, 0.86)',
      pillColors: ['#F9D18E', '#F9D69B', '#FADCA9'],
      bloom: { shadowColor: '#E8A558', shadowOpacity: 0.26, shadowRadius: 12, elevation: 4 },
    },
  ])(
    '$mode: glass layer fills the 68dp pill instead of collapsing to a 2px line',
    async ({ mode, containerBg, pillColors, bloom }) => {
      const screen = await renderTabBar(mode);
      const tree = screen.toJSON();

      // 描边层必须 flex:1 撑满 absoluteFill 外层，否则高度只剩
      // padding 1px × 2 = 2px 横线（白线根因）。
      const border = specularGradient(tree);
      expect(border).toBeDefined();
      const borderStyle = flatStyle(border);
      expect(borderStyle.flex).toBe(1);
      expect(borderStyle.borderRadius).toBe(32);
      expect(borderStyle.padding).toBe(1);

      // 内层（药丸底色）同样 flex:1 + radius 31 裁切，底色真实渲染。
      const inner = (border?.children?.[0] ?? undefined) as TestNode | undefined;
      expect(inner).toBeDefined();
      const innerStyle = flatStyle(inner);
      expect(innerStyle.flex).toBe(1);
      expect(innerStyle.overflow).toBe('hidden');
      expect(innerStyle.borderRadius).toBe(31);
      expect(innerStyle.backgroundColor).toBe(containerBg);

      // 选中胶囊：蜂蜜金三段渐变（规格端点）存在。
      const pill = pillGradient(tree, pillColors);
      expect(pill).toBeDefined();

      // capsule-sea-v6 票02 追加：选中胶囊顶部共享渐变受光高光
      // （1px、内缩 8、两端透明→峰值约 0.35→透明），无旧实色条。
      const highlight = allNodes(tree).find(
        (n) =>
          flatStyle(n).height === 1 &&
          Array.isArray(n.props?.colors) &&
          (n.props.colors as unknown[]).length === 3,
      );
      expect(highlight).toBeDefined();
      expect(flatStyle(highlight).left).toBe(8);
      expect(flatStyle(highlight).right).toBe(8);
      const alphas = ((highlight?.props?.colors as number[]) ?? []).map(
        (c) => ((Number(c) >>> 24) & 0xff) / 255,
      );
      expect(alphas[0]).toBe(0);
      expect(alphas[2]).toBe(0);
      expect(alphas[1]).toBeCloseTo(0.35, 1);
      const solid = allNodes(tree).find(
        (n) =>
          flatStyle(n).height === 1 &&
          flatStyle(n).backgroundColor === 'rgba(255, 250, 232, 0.6)',
      );
      expect(solid).toBeUndefined();

      // 暖金投影载体：带 ctaBloom 且 overflow 不是 hidden
      // （同层 overflow:'hidden' 会把 iOS 阴影裁掉，投影等于没生效）。
      const shadowCarrier = allNodes(tree).find(
        (n) =>
          flatStyle(n).shadowColor === bloom.shadowColor &&
          flatStyle(n).width === 52 &&
          flatStyle(n).height === 32,
      );
      expect(shadowCarrier).toBeDefined();
      const carrierStyle = flatStyle(shadowCarrier);
      expect(carrierStyle.shadowOpacity).toBe(bloom.shadowOpacity);
      expect(carrierStyle.shadowRadius).toBe(bloom.shadowRadius);
      expect(carrierStyle.elevation).toBe(bloom.elevation);
      expect(carrierStyle.overflow).not.toBe('hidden');
      expect(carrierStyle.borderRadius).toBe(16);

      // 胶囊渐变被 radius 16 的裁切层包住，不溢出圆角。
      const clip = allNodes(tree).find(
        (n) =>
          flatStyle(n).overflow === 'hidden' &&
          flatStyle(n).borderRadius === 16 &&
          pillGradient(n, pillColors) !== undefined,
      );
      expect(clip).toBeDefined();
      // 裁切层与投影载体必须是两层（同层 overflow 会裁投影）。
      expect(clip).not.toBe(shadowCarrier);
    },
  );
});
