/**
 * 首页顶部双胶囊上下排（光晕修复批，Williams 批准排查报告推荐）：
 * 上 TA、下你，每枚高 30、宽贴合内容 gap 6，位于麦麦钮左侧、麦麦钮最右
 * （顺序 Logo 标题 → 双胶囊 → 麦麦钮）；GlassSurface 玻璃底删手搓
 * 6 层线；灯点为共享 DollGlowDot 双层光团（无实心芯，守夜黑芯
 * 保留），双灯同呼吸时钟同相位各按状态色散光，想念侧粉色双脉；
 * 访客态 TA 失联灰、右端本机态；点任一枚进灯语页。
 */
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import { createMockDollTransport, DollProvider } from '@/doll/DollProvider';
import type { DollSnapshot } from '@/doll/protocol';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import { ThemeProvider } from '@/theme/ThemeContext';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const mockAuth = {
  status: 'anonymous',
  user: null,
  accessToken: null,
  guestMode: true,
  request: null,
};
jest.mock('@/auth/AuthContext', () => ({
  useOptionalAuth: () => mockAuth,
  useAuth: () => mockAuth,
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const home = readFileSync(join(__dirname, '../app/(tabs)/index.tsx'), 'utf8');
const glowDot = readFileSync(join(__dirname, '../doll/DollGlowDot.tsx'), 'utf8');

async function renderHome(initial: Partial<DollSnapshot>) {
  const transport = createMockDollTransport(initial);
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider>
        <DollProvider transport={transport}>
          <PrototypeProvider useFixtureStatusCards={false}>
            <HomeScreen />
          </PrototypeProvider>
        </DollProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

/** 灯色读内核光晕图 tintColor（无实心芯）；守夜读黑芯底色。 */
function dotColor(view: Awaited<ReturnType<typeof renderHome>>, side: string) {
  const blackCore = view.queryByTestId(`doll-pill-dot-${side}-black-core`);
  if (blackCore) {
    return (
      StyleSheet.flatten(blackCore.props.style) as {
        backgroundColor?: unknown;
      }
    ).backgroundColor;
  }
  return (
    StyleSheet.flatten(
      view.getByTestId(`doll-pill-dot-${side}-core-image`).props.style,
    ) as { tintColor?: unknown }
  ).tintColor;
}

describe('首页双胶囊上下排', () => {
  it('上 TA 下你：两枚胶囊各带灯点+状态字', async () => {
    const view = await renderHome({ partnerEffective: 'out', myState: 'home' });
    await waitFor(() => expect(view.getByText('TA·出门')).toBeTruthy());
    expect(view.getByText('你·在家')).toBeTruthy();
    expect(view.getByTestId('doll-pill-ta')).toBeTruthy();
    expect(view.getByTestId('doll-pill-you')).toBeTruthy();
    expect(dotColor(view, 'left')).toBe('#6FCB9A');
    expect(dotColor(view, 'right')).toBe('#FFB067');
    // 双层光晕（外环+内核）+ 高亮核，无实心芯。
    for (const side of ['left', 'right']) {
      expect(view.getByTestId(`doll-pill-dot-${side}-halo`)).toBeTruthy();
      expect(view.getByTestId(`doll-pill-dot-${side}-core`)).toBeTruthy();
      expect(view.getByTestId(`doll-pill-dot-${side}-kernel`)).toBeTruthy();
      expect(view.queryByTestId(`doll-pill-dot-${side}-black-core`)).toBeNull();
    }
  });

  it('访客态：TA 失联灰，下枚本机态', async () => {
    const view = await renderHome({
      mode: 'local',
      partnerEffective: 'lost',
      myState: 'presleep',
    });
    await waitFor(() => expect(view.getByText('TA·失联')).toBeTruthy());
    expect(view.getByText('你·睡前')).toBeTruthy();
    expect(dotColor(view, 'left')).toBe('#585858');
    expect(dotColor(view, 'right')).toBe('#7C9FD6');
  });

  it('对方想念：上枚粉色双脉，下枚仍本机态', async () => {
    const view = await renderHome({
      partnerEffective: 'home',
      myState: 'out',
      incomingMiss: { id: 'm1', receivedAtMs: Date.now() },
    });
    await waitFor(() => expect(view.getByText('TA·想念')).toBeTruthy());
    expect(view.getByText('你·出门')).toBeTruthy();
    expect(dotColor(view, 'left')).toBe('#FF9AB0');
    expect(dotColor(view, 'right')).toBe('#6FCB9A');
  });

  it('点任一枚胶囊进灯语页', async () => {
    const view = await renderHome({ myState: 'home' });
    await waitFor(() => expect(view.getByText('你·在家')).toBeTruthy());
    const { router } = jest.requireMock('expo-router') as {
      router: { push: jest.Mock };
    };
    await fireEvent.press(view.getByLabelText('打开玩偶灯语（TA）'));
    expect(router.push).toHaveBeenCalledWith('/doll/light');
    await fireEvent.press(view.getByLabelText('打开玩偶灯语（你）'));
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  it('版式：Logo 标题 → 双胶囊 → 麦麦钮（麦麦最右），每枚高 30 宽自适应 gap 6', () => {
    const brand = home.indexOf('TimeMateBrandMark');
    const pills = home.indexOf('doll-pill-ta');
    const mamai = home.indexOf('打开麦麦聊天');
    expect(brand).toBeGreaterThan(-1);
    expect(pills).toBeGreaterThan(brand);
    expect(mamai).toBeGreaterThan(pills);
    expect(home).toMatch(/dollPills: \{\s*gap: 6/);
    expect(home).toMatch(/dollPill: \{[^}]*height: 30/);
    expect(home).not.toMatch(/dollPill: \{[^}]*width: 120/);
  });

  it('玻璃改用 GlassSurface，删 6 层手搓线，光晕不被 overflow 裁剪', () => {
    expect(home).toMatch(/GlassSurface/);
    expect(home).toMatch(/level=\{2\}/);
    for (const gone of [
      'doll-pill-glass-sheen',
      'doll-pill-glass-rim',
      'doll-pill-glass-reflect',
      'dollPillTopHighlight',
      'dollPillBottomShade',
      'dollOnlinePill',
    ]) {
      expect(home).not.toContain(gone);
    }
    const pillStyle = /dollPill: \{([^}]*)\}/.exec(home)?.[1] ?? '';
    expect(pillStyle).not.toMatch(/overflow: 'hidden'/);
  });

  it('双层光晕同心羽化：光中心与占位中心重合，无 shadow 圆盘', async () => {
    const view = await renderHome({ partnerEffective: 'lost', myState: 'home' });
    await waitFor(() => expect(view.getByText('你·在家')).toBeTruthy());
    for (const side of ['left', 'right']) {
      for (const layer of ['halo', 'core', 'kernel']) {
        const style = StyleSheet.flatten(
          view.getByTestId(`doll-pill-dot-${side}-${layer}`).props.style,
        ) as Record<string, unknown>;
        // 占位 18dp，光层中心落在几何中心 (9,9)。
        expect((style.left as number) + (style.width as number) / 2).toBe(9);
        expect((style.top as number) + (style.height as number) / 2).toBe(9);
        expect(style.shadowOpacity).toBeUndefined();
        expect(style.backgroundColor).toBeUndefined();
      }
    }
    // 原生预烘焙 PNG + tintColor，Web radial-gradient + blur。
    expect(glowDot).toMatch(/amber-glow-soft\.png/);
    expect(glowDot).toMatch(/tintColor: color/);
    expect(glowDot).toMatch(/radial-gradient/);
    expect(glowDot).toMatch(/blur\(/);
  });

  it('光晕不被裁剪/盖住：容器 overflow visible，上枚层级高于下枚、顶部行高于主卡', () => {
    // 光团直径 46×呼吸峰值 1.14≈52 > 胶囊高 30，上下尾必然溢出
    // 胶囊边界：上枚下尾落在下枚玻璃上、下枚下尾落在下方主卡上。
    // 页面层解决：各容器显式 overflow:'visible'（原生默认裁剪兜底），
    // 上枚 zIndex 高于下枚、brandRow zIndex 高于后续主卡，
    // 不动共享 GlassSurface/GlassCard 本体，描边阴影保持原样。
    for (const name of ['brandRow', 'brandActions', 'dollPills', 'dollPill']) {
      const block = new RegExp(`${name}: \\{([^}]*)\\}`).exec(home)?.[1] ?? '';
      expect(block).toMatch(/overflow: 'visible'/);
      expect(block).not.toMatch(/overflow: 'hidden'/);
    }
    const brandRow = /brandRow: \{([^}]*)\}/.exec(home)?.[1] ?? '';
    expect(brandRow).toMatch(/zIndex: [1-9]/);
    // 上枚（TA）层级高于下枚（你），光晕尾巴不被下枚玻璃盖住。
    expect(home).toMatch(/testID="doll-pill-ta"[\s\S]*?layer=\{2\}/);
    expect(home).toMatch(/testID="doll-pill-you"[\s\S]*?layer=\{1\}/);
    expect(home).toMatch(/zIndex: layer/);
    expect(home).toMatch(/glowSize=\{46\}/);
  });

  it('双灯共用同一呼吸时钟（DollGlowDot 内 useDollBreathClock 单例）', () => {
    expect(home).toMatch(/DollGlowDot/);
    expect(glowDot).toContain('useDollBreathClock()');
    expect(glowDot).toContain('breathGainAt(breath01)');
    expect(glowDot).toContain('missPulseGainAt');
    // 不学四卡错峰。
    expect(glowDot).not.toMatch(/delayMs|withDelay/);
  });
});
