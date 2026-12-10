import { render } from '@testing-library/react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import { GlassCard } from '@/components/ui/GlassCard';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import { ThemeProvider } from '@/theme/ThemeContext';
import { DARK_THEME, LIGHT_THEME } from '@/theme/themeTokens';

jest.mock('expo-router', () => ({
  router: {
    back: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

// 与 home.test.tsx 相同的渲染尺寸；Jest 下 useWindowDimensions 为
// 750x1334，compact=false，所以 Hero/quickTile 取非紧凑 minHeight。
const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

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

/** First node in the tree matching the predicate. */
const findNode = (root: unknown, predicate: (n: TestNode) => boolean): TestNode | undefined =>
  allNodes(root).find(predicate);

/** Flattened style of one node ({} when absent). */
const flatStyle = (node: TestNode | undefined): Record<string, unknown> =>
  (StyleSheet.flatten(node?.props?.style as never) as Record<string, unknown>) ?? {};

/**
 * The specular border gradient of one card: the direct child of the card's
 * outer View whose host type is the expo-linear-gradient native view.
 * Located by component type, never by gradient colors/locations values —
 * changing the specular stops must not silently unfind it.
 */
const borderGradientOf = (cardNode: TestNode | undefined): TestNode | undefined => {
  if (!cardNode || !Array.isArray(cardNode.children)) return undefined;
  return cardNode.children.find(
    (c) =>
      typeof c === 'object' &&
      c !== null &&
      (c as TestNode).type === 'ViewManagerAdapter_ExpoLinearGradient',
  ) as TestNode | undefined;
};

/** The inner content View: the border gradient's only child. */
const innerViewOf = (cardNode: TestNode | undefined): TestNode | undefined => {
  const gradient = borderGradientOf(cardNode);
  if (!gradient || !Array.isArray(gradient.children)) return undefined;
  const first = gradient.children[0];
  return typeof first === 'object' && first !== null ? (first as TestNode) : undefined;
};

/**
 * Assert the ghost-slab flex chain on one rendered GlassCard, found by
 * testID in the tree: outer keeps its minHeight (+ flex when stretched),
 * and both the border gradient and the inner View carry flex:1, so the
 * chain outer → gradient → inner fills the outer height with no dead zone.
 */
const expectGhostSlabChain = (
  tree: unknown,
  cardTestID: string,
  expected: { minHeight: number; outerFlex?: number },
): void => {
  const card = findNode(tree, (n) => n.props?.testID === cardTestID);
  expect(card).toBeDefined();
  const outer = flatStyle(card);
  expect(outer.minHeight).toBe(expected.minHeight);
  if (expected.outerFlex === undefined) {
    expect(outer.flex).toBeUndefined();
  } else {
    expect(outer.flex).toBe(expected.outerFlex);
  }
  const gradient = borderGradientOf(card);
  expect(gradient).toBeDefined();
  expect(flatStyle(gradient).flex).toBe(1);
  const inner = innerViewOf(card);
  expect(inner).toBeDefined();
  expect(flatStyle(inner).flex).toBe(1);
};

describe('GlassSurface (P2, ui.md §6)', () => {
  it('renders L1/L2/L3 children in both themes', async () => {
    const view = await render(
      <View>
        <GlassSurface theme={DARK_THEME} level={1} testID="surface-dark-1">
          <Text>dark 1</Text>
        </GlassSurface>
        <GlassSurface theme={DARK_THEME} level={2} testID="surface-dark-2">
          <Text>dark 2</Text>
        </GlassSurface>
        <GlassSurface theme={DARK_THEME} level={3} testID="surface-dark-3">
          <Text>dark 3</Text>
        </GlassSurface>
        <GlassSurface theme={LIGHT_THEME} level={1} testID="surface-light-1">
          <Text>light 1</Text>
        </GlassSurface>
        <GlassSurface theme={LIGHT_THEME} level={2} testID="surface-light-2">
          <Text>light 2</Text>
        </GlassSurface>
        <GlassSurface theme={LIGHT_THEME} level={3} testID="surface-light-3">
          <Text>light 3</Text>
        </GlassSurface>
      </View>,
    );
    for (const id of [
      'surface-dark-1',
      'surface-dark-2',
      'surface-dark-3',
      'surface-light-1',
      'surface-light-2',
      'surface-light-3',
    ]) {
      expect(view.getByTestId(id)).toBeTruthy();
    }
    expect(view.getByText('dark 3')).toBeTruthy();
    expect(view.getByText('light 1')).toBeTruthy();
  });

  it('renders two L2 surfaces side by side without mask id collisions', async () => {
    // Each instance derives its SVG gradient id from useId(); a collision
    // would make both cards share one gradient definition.
    const view = await render(
      <View>
        <GlassSurface theme={DARK_THEME} level={2}>
          <Text>first card</Text>
        </GlassSurface>
        <GlassSurface theme={DARK_THEME} level={2}>
          <Text>second card</Text>
        </GlassSurface>
      </View>,
    );
    expect(view.getByText('first card')).toBeTruthy();
    expect(view.getByText('second card')).toBeTruthy();
  });

  it('GlassCard level={1|2|3} delegates to GlassSurface and keeps children', async () => {
    const view = await render(
      <ThemeProvider>
        <GlassCard level={1} testID="card-level-1">
          <Text>card 1</Text>
        </GlassCard>
        <GlassCard level={2} testID="card-level-2">
          <Text>card 2</Text>
        </GlassCard>
        <GlassCard level={3} testID="card-level-3">
          <Text>card 3</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    expect(view.getByTestId('card-level-1')).toBeTruthy();
    expect(view.getByTestId('card-level-2')).toBeTruthy();
    expect(view.getByTestId('card-level-3')).toBeTruthy();
    expect(view.getByText('card 2')).toBeTruthy();
  });

  it('GlassCard level={2} keeps padding/gap off the 1px specular frame', async () => {
    // P4 修复：style 里的 padding 曾把外层 1px 描边顶成 12px 金框。
    // 委托后 padding/gap/flexDirection 应落在内层 View，外层只剩布局。
    const view = await render(
      <ThemeProvider>
        <GlassCard
          level={2}
          testID="card-split"
          style={{ padding: 12, minHeight: 104, flexDirection: 'row', gap: 8 }}
        >
          <Text>split</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    const tree = view.toJSON() as unknown as {
      props?: { style?: unknown };
      children?: unknown[];
    };
    const flatStyles = (node: unknown): Record<string, unknown>[] => {
      const out: Record<string, unknown>[] = [];
      const walk = (n: unknown): void => {
        if (!n || typeof n !== 'object') return;
        const rec = n as { props?: { style?: unknown }; children?: unknown[] };
        const s = rec.props?.style;
        if (Array.isArray(s)) {
          for (const part of s) {
            if (part && typeof part === 'object') out.push(part as Record<string, unknown>);
          }
        } else if (s && typeof s === 'object') {
          out.push(s as Record<string, unknown>);
        }
        if (Array.isArray(rec.children)) rec.children.forEach(walk);
      };
      walk(node);
      return out;
    };
    const styles = flatStyles(tree);
    // 外层（第一个含 borderRadius 的样式）不能带 padding 12
    const outer = styles.find((s) => s.borderRadius === 24);
    expect(outer).toBeDefined();
    expect(outer?.padding).not.toBe(12);
    // 内层应拿到 padding 12 与 gap 8
    expect(styles.some((s) => s.padding === 12 && s.gap === 8)).toBe(true);
    expect(view.getByText('split')).toBeTruthy();
  });

  it('GlassCard without level keeps the legacy rendering path', async () => {
    const view = await render(
      <ThemeProvider>
        <GlassCard testID="card-legacy">
          <Text>legacy</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    expect(view.getByTestId('card-legacy')).toBeTruthy();
    expect(view.getByText('legacy')).toBeTruthy();
  });

  it('L2/L3 content View defaults to width 100% without flex:1 (round-2 §二)', async () => {
    // 旧实现内层默认 flex:1，外部未写死 height 时 Yoga 会 flexBasis:0
    // 把探索页「沉浸房间」/「共同回忆」与我的页资料卡压成 2px 细线。
    const view = await render(
      <GlassSurface theme={DARK_THEME} level={2} testID="surface-noflex">
        <Text>no flex</Text>
      </GlassSurface>,
    );
    const tree = view.toJSON() as unknown as TestNode;
    const inner = innerViewOf(tree);
    expect(inner).toBeDefined();
    const innerStyle = flatStyle(inner);
    expect(innerStyle.width).toBe('100%');
    expect(innerStyle.flex).toBeUndefined();
    expect(innerStyle.overflow).toBe('hidden');
    // 135° 镜面描边必须存在（§五.2）；按原生组件类型定位，不依赖
    // locations [0, 0.38, 1] 的字面值。
    expect(borderGradientOf(tree)).toBeDefined();
    // 外层只承载阴影，绝不能带 overflow:'hidden'（否则 iOS 裁掉阴影）
    const outerStyle = StyleSheet.flatten(
      view.getByTestId('surface-noflex').props.style as never,
    ) as Record<string, unknown>;
    expect(outerStyle.overflow).not.toBe('hidden');
    expect(outerStyle.shadowOpacity).toBe(DARK_THEME.shadow.card.shadowOpacity);
  });

  it('fillHeight adds flex:1 to the inner View, GlassCard passes it through', async () => {
    const innerFlexOf = (root: unknown): unknown => {
      const inners = allNodes(root).filter(
        (n) => flatStyle(n).backgroundColor === DARK_THEME.surface.l2,
      );
      expect(inners).toHaveLength(1);
      return flatStyle(inners[0]).flex;
    };

    const fillView = await render(
      <GlassSurface theme={DARK_THEME} level={3} fillHeight>
        <Text>fill</Text>
      </GlassSurface>,
    );
    expect(innerFlexOf(fillView.toJSON())).toBe(1);

    const noFillView = await render(
      <GlassSurface theme={DARK_THEME} level={2}>
        <Text>nofill</Text>
      </GlassSurface>,
    );
    expect(innerFlexOf(noFillView.toJSON())).toBeUndefined();

    const cardView = await render(
      <ThemeProvider>
        <GlassCard level={2} fillHeight testID="card-fill">
          <Text>card fill</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    expect(innerFlexOf(cardView.toJSON())).toBe(1);
    expect(cardView.getByText('card fill')).toBeTruthy();
  });

  it('fillHeight also gives flex:1 to the specular border gradient (home tile ghost slab)', async () => {
    // 只有内层 flex:1 不够：描边层自身高度仍由内容决定（70），内层在
    // 高度不确定的描边层里伸不开，外层 minHeight 撑出的死区依旧存在。
    // fillHeight 时描边层也要 flex:1，链路 外层→描边→内层 才能逐级撑满。
    const fillView = await render(
      <GlassSurface theme={DARK_THEME} level={2} fillHeight>
        <Text>fill</Text>
      </GlassSurface>,
    );
    expect(flatStyle(borderGradientOf(fillView.toJSON() as unknown as TestNode)).flex).toBe(1);

    const noFillView = await render(
      <GlassSurface theme={DARK_THEME} level={2}>
        <Text>nofill</Text>
      </GlassSurface>,
    );
    expect(
      flatStyle(borderGradientOf(noFillView.toJSON() as unknown as TestNode)).flex,
    ).toBeUndefined();
  });

  it('quickTile: outer keeps minHeight 104 + flex:1, gradient + inner fill (home tile ghost slab)', async () => {
    // 首页九宫格结构（row + wrap + 48.6% Pressable）与 quickTile 样式的
    // 组件级复刻：断言样式链。几何尺寸由真机 Yoga（yoga-layout 3.2.1）
    // 实测：基线 外层 104 / 描边 70 / 内层 68（34dp 死区）；修复后
    // 104 / 104 / 102，无死区。Jest 不算布局，这里断言样式链。
    // 生产首页的同一断言见下面 'production HomeScreen' 一节，那里渲染
    // 真实的 HomeScreen。
    const view = await render(
      <ThemeProvider>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <Pressable style={{ width: '48.6%' }}>
            <GlassCard
              variant="tile"
              level={2}
              fillHeight
              testID="quick-tile"
              style={{
                width: '100%',
                flex: 1,
                minHeight: 104,
                paddingHorizontal: 12,
                paddingVertical: 12,
                justifyContent: 'space-between',
              }}
            >
              <Text>tile</Text>
            </GlassCard>
          </Pressable>
        </View>
      </ThemeProvider>,
    );
    const tree = view.toJSON();
    expectGhostSlabChain(tree, 'quick-tile', { minHeight: 104, outerFlex: 1 });
    // padding 落在内层（内容类），不在外层
    const outerStyle = flatStyle(
      findNode(tree, (n) => n.props?.testID === 'quick-tile'),
    );
    expect(outerStyle.paddingHorizontal).toBeUndefined();
    expect(view.getByText('tile')).toBeTruthy();
  });

  it('Hero: outer keeps minHeight 186, gradient + inner fill (Hero ghost slab)', async () => {
    // Hero 与功能卡同一根因（外层 minHeight 大于内层内容），不同数字：
    // 基线 外层 186 / 描边 155 / 内层 153（31dp 死区）；修复后
    // 186 / 186 / 184。Hero 无 Pressable 包裹，不用外层 flex:1。
    const view = await render(
      <ThemeProvider>
        <GlassCard
          variant="primary"
          level={3}
          fillHeight
          testID="hero-card"
          style={{ minHeight: 186, paddingHorizontal: 20, paddingVertical: 16 }}
        >
          <Text>hero</Text>
        </GlassCard>
      </ThemeProvider>,
    );
    expectGhostSlabChain(view.toJSON(), 'hero-card', { minHeight: 186 });
    expect(view.getByText('hero')).toBeTruthy();
  });

  it('production HomeScreen: quickTile + Hero cards keep the flex chain (home tile ghost slab)', async () => {
    // 断言生产链路：渲染真实的 HomeScreen——真实的 quickTile / Hero
    // GlassCard 配置与真实样式，而不是手写复刻。index.tsx 里拿掉
    // fillHeight、或 quickTile 丢掉 flex:1/minHeight，这个测试就会红。
    const view = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <PrototypeProvider>
          <HomeScreen />
        </PrototypeProvider>
      </SafeAreaProvider>,
    );
    const tree = view.toJSON();
    for (const title of ['玩偶灯语', '情感胶囊', '私密日记', '沉浸房间']) {
      expectGhostSlabChain(tree, `home-quick-tile-${title}`, { minHeight: 104, outerFlex: 1 });
    }
    expectGhostSlabChain(tree, 'home-hero-card', { minHeight: 186 });
    expect(view.getByText('现在就做')).toBeTruthy();
  });
});
