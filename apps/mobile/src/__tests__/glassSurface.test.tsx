import { render } from '@testing-library/react-native';
import { StyleSheet, Text, View } from 'react-native';

import { GlassCard } from '@/components/ui/GlassCard';
import { GlassSurface } from '@/components/ui/GlassSurface';
import { ThemeProvider } from '@/theme/ThemeContext';
import { DARK_THEME, LIGHT_THEME } from '@/theme/themeTokens';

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
    const tree = view.toJSON() as unknown as Record<string, unknown>;
    const nodes: { props?: Record<string, unknown> }[] = [];
    const walk = (n: unknown): void => {
      if (!n || typeof n !== 'object') return;
      const rec = n as { props?: Record<string, unknown>; children?: unknown[] };
      nodes.push(rec);
      if (Array.isArray(rec.children)) rec.children.forEach(walk);
    };
    walk(tree);
    const flat = (s: unknown): Record<string, unknown> =>
      (StyleSheet.flatten(s as never) as Record<string, unknown>) ?? {};
    const inner = nodes
      .map((n) => flat(n.props?.style))
      .find((s) => s.backgroundColor === DARK_THEME.surface.l2);
    expect(inner).toBeDefined();
    expect(inner?.width).toBe('100%');
    expect(inner?.flex).toBeUndefined();
    expect(inner?.overflow).toBe('hidden');
    // 135° 镜面描边必须带 locations [0, 0.38, 1]（§五.2）
    const gradient = nodes.find(
      (n) => JSON.stringify(n.props?.locations) === JSON.stringify([0, 0.38, 1]),
    );
    expect(gradient).toBeDefined();
    // 外层只承载阴影，绝不能带 overflow:'hidden'（否则 iOS 裁掉阴影）
    const outerStyle = flat(view.getByTestId('surface-noflex').props.style);
    expect(outerStyle.overflow).not.toBe('hidden');
    expect(outerStyle.shadowOpacity).toBe(DARK_THEME.shadow.card.shadowOpacity);
  });

  it('fillHeight adds flex:1 to the inner View, GlassCard passes it through', async () => {
    const innerFlexOf = (root: unknown): unknown => {
      const inners: Record<string, unknown>[] = [];
      const walk = (n: unknown): void => {
        if (!n || typeof n !== 'object') return;
        const rec = n as { props?: { style?: unknown }; children?: unknown[] };
        const s = rec.props?.style;
        if (s) {
          const f = StyleSheet.flatten(s as never) as Record<string, unknown>;
          if (f?.backgroundColor === DARK_THEME.surface.l2) inners.push(f);
        }
        if (Array.isArray(rec.children)) rec.children.forEach(walk);
      };
      walk(root);
      expect(inners).toHaveLength(1);
      return inners[0]?.flex;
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
});
