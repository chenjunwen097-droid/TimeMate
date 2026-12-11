/// <reference types="node" />
/**
 * UI v4 fixup（票03遗留 + 票01遗留）。
 *
 * 票03遗留：PrimaryButton 的 primaryPressable 同层带 overflow:'hidden'
 * 与 theme.shadow.ctaBloom，iOS 会把暖金投影整层裁掉（与 FloatingTabBar
 * 选中胶囊修复前同型）。自绘主 CTA（胶囊封存/灯语同步/日记等）同样
 * 同层 overflow + ctaBloom，且缺 1px 奶白内高光；麦麦/聊天共用的
 * MessageComposer 发送键缺 ctaBloom。
 *
 * 票01遗留：_layout 的 rootStage/loading 底色 colors.desk（#1B140F）
 * 与 Splash 统一底色 #160F09 不一致，冷启动过渡会跳一档色。
 *
 * 渲染断言走 floatingTabBar.test 先例（样式链结构断言）；自绘 CTA
 * 分散在重型页面里，用 splashConfig.test 先例的源码结构断言兜底
 * 高光存在性，逐处清单见下方 SELF_DRAWN_CTAS。
 *
 * capsule-sea-v6 票01+02：1px 实色白条（0.55）收敛为共享
 * CtaTopHighlight 横向渐变受光（两端透明→峰值约 0.35→两端透明），
 * 本地 ctaTopHighlight 样式定义清零；胶囊结果页「发送给 TA」补高光；
 * 禁用态与 tone=ink/peach 无高光。
 */
import { render } from '@testing-library/react-native';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/AppChrome';
import { MessageComposer } from '@/messages/components/MessageComposer';
import { ThemeProvider } from '@/theme/ThemeContext';

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() },
}));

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

const gradientWithColors = (tree: unknown, colors: string[]): TestNode | undefined => {
  const argb = colors.map((hex) => parseInt(`FF${hex.slice(1)}`, 16));
  return allNodes(tree).find(
    (n) =>
      n.type === 'ViewManagerAdapter_ExpoLinearGradient' &&
      JSON.stringify(n.props?.colors) === JSON.stringify(argb),
  );
};

/** 共享渐变受光高光节点：1px 高、3 段横向渐变（原生 colors 为 ARGB 整数）。 */
const highlightGradient = (tree: unknown): TestNode | undefined =>
  allNodes(tree).find(
    (n) =>
      flatStyle(n).height === 1 &&
      Array.isArray(n.props?.colors) &&
      (n.props.colors as unknown[]).length === 3,
  );

const highlightAlphas = (node: TestNode | undefined): number[] =>
  ((node?.props?.colors as number[] | undefined) ?? []).map(
    (c) => ((Number(c) >>> 24) & 0xff) / 255,
  );

const expectFadedHighlight = (tree: unknown, inset: number): void => {
  const highlight = highlightGradient(tree);
  expect(highlight).toBeDefined();
  const style = flatStyle(highlight);
  expect(style.left).toBe(inset);
  expect(style.right).toBe(inset);
  expect(style.top).toBe(0);
  // 两端透明、峰值约 0.35 且低于旧实色条 0.55。
  const alphas = highlightAlphas(highlight);
  expect(alphas[0]).toBe(0);
  expect(alphas[2]).toBe(0);
  expect(alphas[1]).toBeGreaterThan(0.2);
  expect(alphas[1]).toBeLessThan(0.55);
  expect(alphas[1]).toBeCloseTo(0.35, 1);
  // 无旧实色 1px 条残留。
  const solid = allNodes(tree).find(
    (n) =>
      flatStyle(n).height === 1 &&
      flatStyle(n).backgroundColor === 'rgba(255, 250, 232, 0.55)',
  );
  expect(solid).toBeUndefined();
};

const readMobileFile = (relativePath: string): string => {
  const fullPath = join(process.cwd(), relativePath);
  if (!existsSync(fullPath)) {
    throw new Error(`文件不存在（请在 apps/mobile 下跑 jest）：${fullPath}`);
  }
  return readFileSync(fullPath, 'utf8');
};

describe('PrimaryButton ctaBloom layering (ui-polish-v4 fixup #03)', () => {
  it.each([
    {
      mode: 'dark' as const,
      ctaColors: ['#F4C482', '#DFA45C', '#C5853E'],
      bloom: { shadowColor: '#F4C482', shadowOpacity: 0.3, shadowRadius: 14, elevation: 6 },
    },
    {
      mode: 'light' as const,
      // 规格浅色 CTA 三段蜂蜜金 #F9D4A7→#F7C894→#F1B46F
      ctaColors: ['#F9D4A7', '#F7C894', '#F1B46F'],
      bloom: { shadowColor: '#E8A558', shadowOpacity: 0.26, shadowRadius: 12, elevation: 4 },
    },
  ])(
    '$mode: shadow carrier is not clipped, gradient+highlight clipped inside',
    async ({ mode, ctaColors, bloom }) => {
      const screen = await render(
        <SafeAreaProvider initialMetrics={metrics}>
          <ThemeProvider initialMode={mode}>
            <PrimaryButton label="封存" onPress={jest.fn()} />
          </ThemeProvider>
        </SafeAreaProvider>,
      );
      const tree = screen.toJSON();

      // 三段蜂蜜金渐变不变。
      const gradient = gradientWithColors(tree, ctaColors);
      expect(gradient).toBeDefined();

      // 1px 渐变受光高光：两端透明淡出、峰值约 0.35、无实色条。
      expectFadedHighlight(tree, 14);

      // 投影载体：带 ctaBloom、overflow 不是 hidden、中间段实色底
      // （Android elevation / iOS 阴影才有药丸轮廓可投）。
      const carrier = allNodes(tree).find(
        (n) => flatStyle(n).shadowColor === bloom.shadowColor,
      );
      expect(carrier).toBeDefined();
      const carrierStyle = flatStyle(carrier);
      expect(carrierStyle.shadowOpacity).toBe(bloom.shadowOpacity);
      expect(carrierStyle.shadowRadius).toBe(bloom.shadowRadius);
      expect(carrierStyle.elevation).toBe(bloom.elevation);
      expect(carrierStyle.overflow).not.toBe('hidden');
      expect(carrierStyle.borderRadius).toBe(999);
      expect(carrierStyle.backgroundColor).toBe(ctaColors[1]);

      // 渐变被内层裁切层包住，裁切层与投影载体必须是两层。
      const clip = allNodes(tree).find(
        (n) =>
          flatStyle(n).overflow === 'hidden' &&
          flatStyle(n).borderRadius === 999 &&
          gradientWithColors(n, ctaColors) !== undefined,
      );
      expect(clip).toBeDefined();
      expect(clip).not.toBe(carrier);
    },
  );
});

describe('MessageComposer send key ctaBloom (ui-polish-v4 fixup #03)', () => {
  it('dark: send key carries ctaBloom unclipped with 1px highlight', async () => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider initialMode="dark">
          <MessageComposer
            value="你好"
            onChangeText={jest.fn()}
            onSend={jest.fn()}
            onVoiceStart={jest.fn(async () => true)}
            onVoiceRelease={jest.fn()}
            onVoiceCancel={jest.fn()}
            onVoiceTranscribe={jest.fn()}
            onAlbum={jest.fn()}
            onCamera={jest.fn()}
            onFile={jest.fn()}
            onBilateral={jest.fn()}
            recording={false}
            uploading={false}
          />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    const tree = screen.toJSON();

    const carrier = allNodes(tree).find(
      (n) =>
        flatStyle(n).shadowColor === '#F4C482' &&
        flatStyle(n).width === 44 &&
        flatStyle(n).height === 44,
    );
    expect(carrier).toBeDefined();
    const carrierStyle = flatStyle(carrier);
    expect(carrierStyle.shadowOpacity).toBe(0.3);
    expect(carrierStyle.shadowRadius).toBe(14);
    expect(carrierStyle.elevation).toBe(6);
    expect(carrierStyle.overflow).not.toBe('hidden');
    expect(carrierStyle.borderRadius).toBe(15);
    expect(carrierStyle.backgroundColor).toBe('#DFA45C');

    // 小尺寸发送钮内缩 8 参数化。
    expectFadedHighlight(tree, 8);
  });
});

describe('PrimaryButton highlight gating (capsule-sea-v6 票01)', () => {
  it.each([
    { name: 'disabled', props: { disabled: true } },
    { name: 'tone=ink', props: { tone: 'ink' as const } },
    { name: 'tone=peach', props: { tone: 'peach' as const } },
  ])('$name: no top highlight', async ({ props }) => {
    const screen = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider initialMode="dark">
          <PrimaryButton label="封存" onPress={jest.fn()} {...props} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
    expect(highlightGradient(screen.toJSON())).toBeUndefined();
  });
});

describe('shared CtaTopHighlight component (capsule-sea-v6 票01)', () => {
  it('is a 1px horizontal gradient, transparent ends, ~0.35 peak, inset param', () => {
    const source = readMobileFile('src/components/ui/CtaTopHighlight.tsx');
    expect(source).toContain('export function CtaTopHighlight');
    expect(source).toContain('inset = 14');
    expect(source).toContain("'rgba(255, 250, 232, 0)'");
    expect(source).toContain("'rgba(255, 250, 232, 0.35)'");
    expect(source).not.toContain('0.55');
    expect(source).toContain('height: 1');
    expect(source).toContain('start={{ x: 0, y: 0 }}');
    expect(source).toContain('end={{ x: 1, y: 0 }}');
    expect(source).toContain('pointerEvents="none"');
  });

  it('AppChrome PrimaryButton uses the shared highlight, no local copy', () => {
    const source = readMobileFile('src/components/AppChrome.tsx');
    expect(source).toContain("from './ui/CtaTopHighlight'");
    expect(source).toContain('<CtaTopHighlight');
    expect(source).not.toContain('ctaTopHighlight');
    expect(source).not.toContain("backgroundColor: 'rgba(255, 250, 232, 0.55)'");
  });
});

/**
 * 自绘主 CTA 清单（50dp 药丸、theme.accent.cta 渐变）：
 * 每处应有共享 CtaTopHighlight（本地 ctaTopHighlight 定义清零），
 * 且投影载体样式不再同层 overflow:'hidden' 裁掉 ctaBloom
 * （胶囊结果页 sendCta 的 overflow 为既有行为，本票只补高光不动载体）。
 */
const SELF_DRAWN_CTAS: { file: string; highlights: number; carrierStyles: string[] }[] = [
  { file: 'src/app/doll/light.tsx', highlights: 1, carrierStyles: ['syncCta'] },
  { file: 'src/app/emotion/capsule.tsx', highlights: 2, carrierStyles: ['sealButton', 'capsuleCta'] },
  // capsule-sea-v6 票02：「发送给 TA」补共享高光（行为变化）。
  { file: 'src/app/emotion/capsule-result.tsx', highlights: 1, carrierStyles: [] },
  {
    file: 'src/messages/components/MessageComposer.tsx',
    highlights: 1,
    carrierStyles: [],
  },
  { file: 'src/app/emotion/diary.tsx', highlights: 1, carrierStyles: ['emptyCta'] },
  { file: 'src/app/emotion/diary-editor.tsx', highlights: 1, carrierStyles: ['saveCta'] },
  {
    file: 'src/components/emotion/CapsuleUnsealSheet.tsx',
    highlights: 1,
    carrierStyles: ['primaryButton'],
  },
  // capsule-sea-v6 票02 追加（Williams 改定）：麦麦「填入聊天输入框」
  // 金色按钮 ×2 与 TabBar 选中胶囊一并收敛共享高光。
  { file: 'src/app/mamai/index.tsx', highlights: 2, carrierStyles: [] },
  {
    file: 'src/components/FloatingTabBar.tsx',
    highlights: 1,
    carrierStyles: ['slidingPill'],
  },
];

describe('self-drawn primary CTAs highlight (ui-polish-v4 fixup #03)', () => {
  it.each(SELF_DRAWN_CTAS)(
    '$file: $highlights highlight(s), carrier style(s) not overflow-hidden',
    ({ file, highlights, carrierStyles }) => {
      const source = readMobileFile(file);
      const usages = source.match(/<CtaTopHighlight/g) ?? [];
      expect(usages.length).toBeGreaterThanOrEqual(highlights);
      expect(source).toMatch(
        /from '(@\/components\/ui\/CtaTopHighlight|\.\/ui\/CtaTopHighlight)'/,
      );
      // 本地复制样式清零：无定义、无引用、无旧实色条。
      expect(source).not.toContain('ctaTopHighlight');
      expect(source).not.toContain("backgroundColor: 'rgba(255, 250, 232, 0.55)'");
      for (const name of carrierStyles) {
        const block = source.match(new RegExp(`${name}: \\{[^}]*\\}`))?.[0];
        expect(block).toBeDefined();
        expect(block).not.toContain("overflow: 'hidden'");
      }
    },
  );
});

describe('self-drawn CTA highlight gating retained (capsule-sea-v6 票02)', () => {
  it('light syncing / diary-editor canSave / capsule canGenerate / result sendEnabled gate the highlight', () => {
    expect(readMobileFile('src/app/doll/light.tsx')).toContain(
      '{!syncing ? <CtaTopHighlight /> : null}',
    );
    expect(readMobileFile('src/app/emotion/diary-editor.tsx')).toContain(
      '{canSave ? <CtaTopHighlight /> : null}',
    );
    expect(readMobileFile('src/app/emotion/capsule.tsx')).toContain(
      '{canGenerate ? (',
    );
    expect(readMobileFile('src/app/emotion/capsule-result.tsx')).toContain(
      '{sendEnabled ? <CtaTopHighlight /> : null}',
    );
    expect(
      readMobileFile('src/messages/components/MessageComposer.tsx'),
    ).toContain('{!primaryDisabled ? <CtaTopHighlight inset={8} /> : null}');
    expect(
      readMobileFile('src/components/emotion/CapsuleUnsealSheet.tsx'),
    ).toContain('{!dollBusy ? <CtaTopHighlight /> : null}');
    // 麦麦紧凑金钮 ×2、TabBar 选中胶囊：小圆角内缩 8，无本地高光样式。
    const mamai = readMobileFile('src/app/mamai/index.tsx');
    expect(mamai.match(/<CtaTopHighlight inset=\{8\} \/>/g)).toHaveLength(2);
    const tabBar = readMobileFile('src/components/FloatingTabBar.tsx');
    expect(tabBar).toContain('<CtaTopHighlight inset={8} />');
    expect(tabBar).not.toContain('tabPillTopHighlight');
    expect(tabBar).not.toContain("backgroundColor: 'rgba(255, 250, 232, 0.6)'");
  });
});

describe('root stage background (ui-polish-v4 fixup #01)', () => {
  it('_layout rootStage/loading use DARK_THEME token like LaunchSplashOverlay, not a literal', () => {
    const source = readMobileFile('src/app/_layout.tsx');
    expect(source).not.toContain('backgroundColor: colors.desk');
    // 与 LaunchSplashOverlay 同一 token 来源，不再硬编码底色字面量。
    expect(source).toContain("import { DARK_THEME } from '@/theme/themeTokens';");
    expect(source).not.toContain('#160F09');
    const unified = source.match(/backgroundColor: DARK_THEME\.bg\.baseGradient\[0\]/g) ?? [];
    expect(unified.length).toBeGreaterThanOrEqual(2);
  });
});
