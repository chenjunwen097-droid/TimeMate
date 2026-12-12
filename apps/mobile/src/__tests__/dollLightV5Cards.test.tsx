/// <reference types="node" />
/**
 * doll-light-v5 票03：说明书对齐与 8 卡重排（Williams 修正覆盖旧票文）。
 * 命名睡前/入睡保留，想念/待配对/守夜按说明书；App 内统一呼吸
 * 周期 4s、下限 0.15、8 灯点共用同一时钟同步闪烁，亮度只由滑条
 * 控制；dnd 无光、想念双脉事件不保持选中 8s 回原状态、idle 参与
 * 同步呼吸；失联/待配对不可选，守夜是开关（本地态，票05 接后端）。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DollLightScreen from '@/app/doll/light';
import {
  DOLL_MISS_EVENT_DURATION_MS,
  DOLL_PRESENCE_LIST,
  DOLL_PRESENCE_META,
  DOLL_UNIFIED_BREATH_FLOOR,
  DOLL_UNIFIED_BREATH_PERIOD_SECONDS,
  isDollPresencePressable,
} from '@/doll/protocol';
import { DOLL_GLOW_COLORS } from '@/doll/coreColors';
import { DollProvider } from '@/doll/DollProvider';
import { ThemeProvider } from '@/theme/ThemeContext';
import { DARK_THEME, LIGHT_THEME } from '@/theme/themeTokens';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const EXPECTED_LIGHTS = {
  home: '#FFB067',
  out: '#6FCB9A',
  presleep: '#7C9FD6',
  sleep: '#FFB067',
  miss: '#FF9AB0',
  lost: '#585858',
  idle: '#FFB067',
  dnd: '#000000',
};

async function renderScreen() {
  return render(
    <SafeAreaProvider initialMetrics={metrics}>
      <ThemeProvider>
        <DollProvider>
          <DollLightScreen />
        </DollProvider>
      </ThemeProvider>
    </SafeAreaProvider>,
  );
}

function heartColor(view: Awaited<ReturnType<typeof renderScreen>>): unknown {
  // 光晕修复批：大爱心当前色读羽化资产外层 tintColor（守夜为黑）。
  const style = StyleSheet.flatten(
    view.getByTestId('heart-feather-outer-image').props.style,
  ) as { tintColor?: unknown };
  return style.tintColor;
}

describe('票03 契约层：命名 / 顺序 / 删小字与旧色表', () => {
  it('顺序为想念、出门、睡前、入睡、在家、失联、待配对、守夜', () => {
    expect(DOLL_PRESENCE_LIST.map((m) => m.state)).toEqual([
      'miss',
      'out',
      'presleep',
      'sleep',
      'home',
      'lost',
      'idle',
      'dnd',
    ]);
    expect(DOLL_PRESENCE_LIST.map((m) => m.label)).toEqual([
      '想念',
      '出门',
      '睡前',
      '入睡',
      '在家',
      '失联',
      '待配对',
      '守夜',
    ]);
  });

  it('meta 无解释小字与旧 ledColor 字段，源码无残留引用', () => {
    for (const meta of Object.values(DOLL_PRESENCE_META)) {
      expect(meta).not.toHaveProperty('description');
      expect(meta).not.toHaveProperty('ledColor');
    }
    const protocol = readFileSync(
      join(__dirname, '../doll/protocol.ts'),
      'utf8',
    );
    const light = readFileSync(
      join(__dirname, '../app/doll/light.tsx'),
      'utf8',
    );
    expect(protocol).not.toMatch(/\bdescription\s*:/);
    expect(protocol).not.toMatch(/\bledColor\b/);
    expect(light).not.toMatch(/\.description\b/);
    expect(light).not.toMatch(/\bledColor\b/);
  });

  it('性质分类：真状态/事件/系统不可选/守夜覆盖开关', () => {
    expect(DOLL_PRESENCE_META.home.kind).toBe('state');
    expect(DOLL_PRESENCE_META.out.kind).toBe('state');
    expect(DOLL_PRESENCE_META.presleep.kind).toBe('state');
    expect(DOLL_PRESENCE_META.sleep.kind).toBe('state');
    expect(DOLL_PRESENCE_META.miss.kind).toBe('event');
    expect(DOLL_PRESENCE_META.lost.kind).toBe('system');
    expect(DOLL_PRESENCE_META.idle.kind).toBe('system');
    expect(DOLL_PRESENCE_META.dnd.kind).toBe('override');
    expect(isDollPresencePressable('lost')).toBe(false);
    expect(isDollPresencePressable('idle')).toBe(false);
    for (const state of ['home', 'out', 'presleep', 'sleep', 'miss', 'dnd'] as const) {
      expect(isDollPresencePressable(state)).toBe(true);
    }
  });

  it('灯点波形函数全带 worklet 标记（闪退教训）', () => {
    const light = readFileSync(
      join(__dirname, '../app/doll/light.tsx'),
      'utf8',
    );
    // 票04：呼吸/双脉波形收进 DollBigHeart 与大爱心共用；
    // 光晕修复批：灯点增益 dollGlowGainAt 随共享组件 DollGlowDot。
    const heart = readFileSync(
      join(__dirname, '../doll/DollBigHeart.tsx'),
      'utf8',
    );
    for (const name of ['breathGainAt', 'missPulseGainAt']) {
      const start = heart.indexOf(`function ${name}(`);
      expect(start).toBeGreaterThanOrEqual(0);
      expect(heart.slice(start, start + 400)).toContain("'worklet';");
    }
    const glowDot = readFileSync(
      join(__dirname, '../doll/DollGlowDot.tsx'),
      'utf8',
    );
    const dotStart = glowDot.indexOf('function dollGlowGainAt(');
    expect(dotStart).toBeGreaterThanOrEqual(0);
    expect(glowDot.slice(dotStart, dotStart + 400)).toContain("'worklet';");
    // 票07：8 灯点共用全局呼吸时钟单例，页面不自建 breath。
    expect(light).not.toMatch(/const breath = useSharedValue/);
    expect(light.match(/const breath = useDollBreathClock\(\)/g)).toHaveLength(1);
  });

  it('统一呼吸常量：周期 4s、下限 0.15、想念事件 8s', () => {
    expect(DOLL_UNIFIED_BREATH_PERIOD_SECONDS).toBe(4);
    expect(DOLL_UNIFIED_BREATH_FLOOR).toBe(0.15);
    expect(DOLL_MISS_EVENT_DURATION_MS).toBe(8000);
  });
});

describe('票03 主题：说明书色值 + 统一周期', () => {
  it('dollLights 深浅共用说明书色表（守夜全黑）', () => {
    expect(DARK_THEME.dollLights).toEqual(EXPECTED_LIGHTS);
    expect(LIGHT_THEME.dollLights).toEqual(EXPECTED_LIGHTS);
  });

  it('dollBreathDurations 8 态统一 4s（例外波形由 UI 处理）', () => {
    const expected = {
      home: 4,
      out: 4,
      presleep: 4,
      sleep: 4,
      miss: 4,
      lost: 4,
      idle: 4,
      dnd: 4,
    };
    expect(DARK_THEME.dollBreathDurations).toEqual(expected);
    expect(LIGHT_THEME.dollBreathDurations).toEqual(expected);
  });
});

describe('票03 灯语页卡片行为', () => {
  it('卡片仅灯点+名称：无解释小字，旧名空闲/勿扰消失', async () => {
    const view = await renderScreen();
    for (const label of ['想念', '出门', '睡前', '入睡', '在家', '失联', '待配对', '守夜']) {
      expect(view.getByLabelText(label)).toBeTruthy();
    }
    expect(view.queryByText('空闲')).toBeNull();
    expect(view.queryByText('勿扰')).toBeNull();
    for (const desc of [
      '暖灯常亮 · 欢迎靠近',
      '柔白微光 · 离线待机',
      '渐暗烛光 · 准备晚安',
      '极暗月光 · 夜间静音',
      '琥珀心跳 · 正在想你',
      '微弱蓝调 · 等待连接',
      '浅雾呼吸 · 随时可聊',
      '深紫静默 · 专注休息',
    ]) {
      expect(view.queryByText(desc)).toBeNull();
    }
  });

  it('失联/待配对不可选：disabled 且点按不改大爱心', async () => {
    const view = await renderScreen();
    expect(heartColor(view)).toBe('#FFB067');
    for (const label of ['失联', '待配对']) {
      const card = view.getByLabelText(label);
      expect(card.props.accessibilityState?.disabled).toBe(true);
      await fireEvent.press(card);
      expect(heartColor(view)).toBe('#FFB067');
    }
  });

  it('真状态可选并保持选中，选中边框用该态色', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByLabelText('出门'));
    expect(heartColor(view)).toBe('#6FCB9A');
    const card = view.getByLabelText('出门');
    expect(card.props.accessibilityState?.selected).toBe(true);
    const style = StyleSheet.flatten(card.props.style) as {
      borderColor?: unknown;
    };
    expect(style.borderColor).toBe('#6FCB9A');
  });

  it('守夜是开关：开启大爱心全黑、再点关回原状态', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByLabelText('出门'));
    const dnd = view.getByLabelText('守夜');
    expect(dnd.props.accessibilityRole).toBe('switch');
    await fireEvent.press(dnd);
    expect(view.getByLabelText('守夜').props.accessibilityState?.checked).toBe(true);
    expect(heartColor(view)).toBe('#000000');
    await fireEvent.press(view.getByLabelText('守夜'));
    expect(view.getByLabelText('守夜').props.accessibilityState?.checked).toBe(false);
    expect(heartColor(view)).toBe('#6FCB9A');
  });

  it('想念不保持选中：点按亮藕粉，8s 后回原状态', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByLabelText('出门'));
    // 捕获想念事件的 setTimeout：断言延迟恰为 8000ms，再手动触发
    // 回调验回原状态（jest-expo fake timers 会干扰 RNTL 渲染）。
    const setTimeoutSpy = jest.spyOn(global, 'setTimeout');
    try {
      await fireEvent.press(view.getByLabelText('想念'));
      expect(
        view.getByLabelText('想念').props.accessibilityState?.selected,
      ).toBe(false);
      expect(heartColor(view)).toBe('#FF9AB0');
      const missTimerIndex = setTimeoutSpy.mock.calls.findIndex(
        (call) => call[1] === DOLL_MISS_EVENT_DURATION_MS,
      );
      expect(missTimerIndex).toBeGreaterThanOrEqual(0);
      await act(async () => {
        (setTimeoutSpy.mock.calls[missTimerIndex][0] as () => void)();
      });
      // 手动触发后清真实计时器，避免 Jest 悬挂等 8s。
      clearTimeout(
        setTimeoutSpy.mock.results[missTimerIndex]
          .value as ReturnType<typeof setTimeout>,
      );
      await waitFor(() => {
        expect(heartColor(view)).toBe('#6FCB9A');
      });
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });

  it('灯点：守夜无光（双层光晕 0、黑芯保留），其余为双层光团染增艳色', async () => {
    const view = await renderScreen();
    for (const layer of ['halo', 'core']) {
      const dndGlow = StyleSheet.flatten(
        view.getByTestId(`doll-dot-dnd-${layer}`).props.style,
      ) as { opacity?: number };
      expect(dndGlow.opacity).toBe(0);
    }
    const dndCore = StyleSheet.flatten(
      view.getByTestId('doll-dot-dnd-black-core').props.style,
    ) as { backgroundColor?: unknown };
    expect(dndCore.backgroundColor).toBe('#000000');
    for (const state of Object.keys(EXPECTED_LIGHTS)) {
      // 无实心芯：芯层光晕图 tintColor 为增艳色（2026-12-12
      // 小熊式深浅统一，coreColors 单一事实源；说明书色表本身
      // 仍由上面 dollLights 断言守卫）。
      const coreImage = StyleSheet.flatten(
        view.getByTestId(`doll-dot-${state}-core-image`).props.style,
      ) as { tintColor?: unknown };
      expect(coreImage.tintColor).toBe(
        DOLL_GLOW_COLORS.dark[state as keyof typeof EXPECTED_LIGHTS],
      );
      const glow = StyleSheet.flatten(
        view.getByTestId(`doll-dot-${state}-halo`).props.style,
      ) as { opacity?: number };
      if (state !== 'dnd') expect(glow.opacity).toBeGreaterThan(0);
    }
  });

  it('亮度滑条联动灯点光晕：调亮后光晕不透明度增大', async () => {
    const view = await renderScreen();
    const glowOpacity = () =>
      (
        StyleSheet.flatten(
          view.getByTestId('doll-dot-home-halo').props.style,
        ) as { opacity?: number }
      ).opacity as number;
    const before = glowOpacity();
    const slider = view.getByLabelText('灯效亮度');
    await fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    await fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    expect(glowOpacity()).toBeGreaterThan(before);
  });
});

describe('2026-12-12 真机反馈：状态卡文字右移且 8 卡对齐', () => {
  it('8 卡光点定宽槽同宽，文字从固定位置开始（含守夜）', async () => {
    const view = await renderScreen();
    const slotWidths = DOLL_PRESENCE_LIST.map((item) => {
      const slot = StyleSheet.flatten(
        view.getByTestId(`doll-dot-slot-${item.state}`).props.style,
      ) as { width?: number; alignItems?: string };
      expect(slot.alignItems).toBe('center');
      return slot.width;
    });
    // 定宽槽：8 卡全同宽，文字起始 x = 卡内边距 + 槽宽 + gap，严格对齐。
    expect(new Set(slotWidths).size).toBe(1);
    expect(slotWidths[0]).toBeGreaterThanOrEqual(42);
    for (const item of DOLL_PRESENCE_LIST) {
      expect(view.getByTestId(`doll-label-${item.state}`)).toBeTruthy();
    }
  });
});
