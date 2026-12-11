/**
 * 首页顶部胶囊双端（Williams 定）：左 TA、右你，玻璃质感深浅双模式。
 * 双灯同呼吸时钟同相位各按状态色散光；想念侧粉色双脉；
 * 访客态 TA 失联灰、右端本机态；点胶囊进灯语页。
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

function dotColor(view: Awaited<ReturnType<typeof renderHome>>, testID: string) {
  const style = StyleSheet.flatten(view.getByTestId(testID).props.style) as {
    backgroundColor?: unknown;
  };
  return style.backgroundColor;
}

describe('首页胶囊双端', () => {
  it('左 TA 右你：两端灯点+状态字，中间小爱心', async () => {
    const view = await renderHome({ partnerEffective: 'out', myState: 'home' });
    await waitFor(() => expect(view.getByText('TA·出门')).toBeTruthy());
    expect(view.getByText('你·在家')).toBeTruthy();
    expect(view.getByTestId('doll-pill-heart')).toBeTruthy();
    expect(dotColor(view, 'doll-pill-dot-left')).toBe('#6FCB9A');
    expect(dotColor(view, 'doll-pill-dot-right')).toBe('#FFB067');
    expect(view.getByTestId('doll-pill-glow-left')).toBeTruthy();
    expect(view.getByTestId('doll-pill-glow-right')).toBeTruthy();
  });

  it('访客态：TA 失联灰，右端本机态', async () => {
    const view = await renderHome({
      mode: 'local',
      partnerEffective: 'lost',
      myState: 'presleep',
    });
    await waitFor(() => expect(view.getByText('TA·失联')).toBeTruthy());
    expect(view.getByText('你·睡前')).toBeTruthy();
    expect(dotColor(view, 'doll-pill-dot-left')).toBe('#585858');
    expect(dotColor(view, 'doll-pill-dot-right')).toBe('#7C9FD6');
  });

  it('对方想念：左端粉色双脉，右端仍本机态', async () => {
    const view = await renderHome({
      partnerEffective: 'home',
      myState: 'out',
      incomingMiss: { id: 'm1', receivedAtMs: Date.now() },
    });
    await waitFor(() => expect(view.getByText('TA·想念')).toBeTruthy());
    expect(view.getByText('你·出门')).toBeTruthy();
    expect(dotColor(view, 'doll-pill-dot-left')).toBe('#FF9AB0');
    expect(dotColor(view, 'doll-pill-dot-right')).toBe('#6FCB9A');
  });

  it('点胶囊进灯语页', async () => {
    const view = await renderHome({ myState: 'home' });
    await waitFor(() => expect(view.getByText('你·在家')).toBeTruthy());
    await fireEvent.press(view.getByLabelText('打开玩偶灯语'));
    const { router } = jest.requireMock('expo-router') as {
      router: { push: jest.Mock };
    };
    expect(router.push).toHaveBeenCalledWith('/doll/light');
  });

  it('玻璃质感深浅双模式：垂直渐变+高光边，无对角渐变', () => {
    expect(home).toContain('doll-pill-glass');
    expect(home).toMatch(/isDark[\s\S]{0,400}rgba\(255, 240, 220/);
    expect(home).not.toMatch(/dollOnlinePill[\s\S]{0,600}135deg/);
  });

  it('散光真羽化且与灯点同心：光晕不裁切、显式居中、无圆硬边', async () => {
    const view = await renderHome({ partnerEffective: 'lost', myState: 'home' });
    await waitFor(() => expect(view.getByText('你·在家')).toBeTruthy());
    for (const side of ['left', 'right']) {
      const glow = StyleSheet.flatten(
        view.getByTestId(`doll-pill-glow-${side}`).props.style,
      ) as Record<string, unknown>;
      const dot = StyleSheet.flatten(
        view.getByTestId(`doll-pill-dot-${side}`).props.style,
      ) as Record<string, unknown>;
      // 光晕与灯点中心都落在 12dp wrap 的几何中心 (6,6)
      expect((glow.left as number) + (glow.width as number) / 2).toBe(6);
      expect((glow.top as number) + (glow.height as number) / 2).toBe(6);
      expect((dot.left as number) + (dot.width as number) / 2).toBe(6);
      expect((dot.top as number) + (dot.height as number) / 2).toBe(6);
      // 无 shadow 圆盘、无 borderRadius 硬边圆
      expect(glow.shadowOpacity).toBeUndefined();
      expect(glow.borderRadius).toBeUndefined();
    }
    // SVG 尺寸与光晕容器一致（不裁切渐变尾巴），尾端透明度归零
    expect(home).toContain('width={PILL_GLOW_SIZE} height={PILL_GLOW_SIZE}');
    expect(home).toMatch(/offset="100%"[^>]*stopOpacity=\{0\}/);
    expect(home).toMatch(/offset="72%"[^>]*stopOpacity=\{0\.0[0-9]\}/);
  });

  it('玻璃质感加强：顶部光泽带+内描边+底部反光双模式', async () => {
    const view = await renderHome({ myState: 'home' });
    await waitFor(() => expect(view.getByText('你·在家')).toBeTruthy());
    expect(view.getByTestId('doll-pill-glass-sheen')).toBeTruthy();
    expect(view.getByTestId('doll-pill-glass-rim')).toBeTruthy();
    expect(view.getByTestId('doll-pill-glass-reflect')).toBeTruthy();
  });

  it('双灯共用同一呼吸时钟（DollPillDot 内 useDollBreathClock 单例）', () => {
    expect(home).toContain('useDollBreathClock()');
    expect(home).toContain('breathGainAt(breath.value)');
    expect(home).toContain('missPulseGainAt');
  });
});
