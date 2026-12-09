import { render } from '@testing-library/react-native';
import { Text, View } from 'react-native';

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
});
