/// <reference types="node" />
/**
 * doll-light-v5 票04：大爱心渐变羽化 + 轻拍散光拖尾。
 * 规格修正覆盖旧文：App 统一呼吸 4s/下限 0.15/亮度滑条控制，
 * 大爱心与 8 灯点共用同一呼吸时钟（字面同一 shared value）；
 * 守夜全黑只留渐变轮廓；想念双脉主显示 8s 回原状态；入睡心口
 * 余烬小簇、失联散点弱光（范围区分，亮度/周期统一）；边界渐变
 * 羽化无硬边无白圈；轻拍=多层径向散光错峰+拖尾衰减，无光环/
 * 光波圈/scale 膨胀；过渡 700/300/2000/2000/400ms；worklet 全标记。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { useSharedValue } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DollLightScreen from '@/app/doll/light';
import {
  DollBigHeart,
  PAT_SCATTER_DURATION_MS,
  PAT_SCATTER_LAYERS,
  breathGainAt,
  dollHeartGainAt,
  dollHeartRangeFor,
  dollHeartTransitionMs,
  missPulseGainAt,
  patScatterLayerGainAt,
} from '@/doll/DollBigHeart';
import { DollProvider } from '@/doll/DollProvider';
import type { DollPresenceState } from '@/doll/protocol';
import { ThemeProvider } from '@/theme/ThemeContext';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

const SPEC_COLORS: Record<string, string> = {
  在家: '#FFB067',
  出门: '#6FCB9A',
  睡前: '#7C9FD6',
  入睡: '#FFB067',
  想念: '#FF9AB0',
  失联: '#585858',
  待配对: '#FFB067',
  守夜: '#000000',
};

function flattenStyle(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) {
    return Object.assign({}, ...style.map(flattenStyle));
  }
  return (style ?? {}) as Record<string, unknown>;
}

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

/** 直接渲染大爱心（失联/待配对在页面不可选，范围映射在此验）。 */
function HeartHarness({ state, color }: { state: DollPresenceState; color: string }) {
  const breath = useSharedValue(0.5);
  const missProgress = useSharedValue(-1);
  const brightness = useSharedValue(0.68);
  const patProgress = useSharedValue(-1);
  return (
    <DollBigHeart
      state={state}
      color={color}
      breath={breath}
      missProgress={missProgress}
      brightness={brightness}
      patProgress={patProgress}
    />
  );
}

describe('票04 纯函数：统一呼吸 / 双脉 / 过渡 / 散光拖尾', () => {
  it('呼吸增益余弦^2.2 带下限 0.15，不呼吸到全黑', () => {
    expect(breathGainAt(0)).toBeCloseTo(0.15, 6);
    expect(breathGainAt(1)).toBeCloseTo(1, 6);
    expect(breathGainAt(0.5)).toBeCloseTo(0.15 + 0.85 * Math.pow(0.5, 2.2), 6);
    expect(breathGainAt(-1)).toBeCloseTo(0.15, 6);
    expect(breathGainAt(2)).toBeCloseTo(1, 6);
  });

  it('想念双脉：双峰 + 常量保持 + 末段淡出，共 8s', () => {
    const peak1 = missPulseGainAt(150);
    const valley = missPulseGainAt(425);
    const peak2 = missPulseGainAt(725);
    expect(peak1).toBeGreaterThan(0.9);
    expect(peak2).toBeGreaterThan(0.9);
    expect(valley).toBeLessThan(peak1);
    expect(valley).toBeLessThan(peak2);
    expect(missPulseGainAt(4000)).toBeCloseTo(0.45, 6);
    expect(missPulseGainAt(6000)).toBeCloseTo(0.45, 6);
    expect(missPulseGainAt(7000)).toBeLessThan(0.45);
    expect(missPulseGainAt(8000)).toBeCloseTo(0.15, 6);
  });

  it('大爱心增益：守夜恒 0、想念走双脉、其余走统一呼吸', () => {
    expect(dollHeartGainAt('dnd', 1, 0.04)).toBe(0);
    expect(dollHeartGainAt('home', 0, -1)).toBeCloseTo(0.15, 6);
    expect(dollHeartGainAt('idle', 1, -1)).toBeCloseTo(1, 6);
    expect(dollHeartGainAt('miss', 0, 150 / 8000)).toBeGreaterThan(0.9);
  });

  it('范围映射：入睡余烬小簇、失联散点、守夜全黑、其余全板', () => {
    expect(dollHeartRangeFor('sleep')).toBe('ember');
    expect(dollHeartRangeFor('lost')).toBe('scattered');
    expect(dollHeartRangeFor('dnd')).toBe('blackout');
    for (const state of ['home', 'out', 'presleep', 'miss', 'idle'] as const) {
      expect(dollHeartRangeFor(state)).toBe('full');
    }
  });

  it('过渡时长：交叉淡入 700 / 想念进 300 出 0（融回在波形内）/ 进余烬 2000 / 进守夜 400', () => {
    expect(dollHeartTransitionMs('home', 'out')).toBe(700);
    expect(dollHeartTransitionMs('home', 'miss')).toBe(300);
    expect(dollHeartTransitionMs('miss', 'home')).toBe(0);
    expect(dollHeartTransitionMs('home', 'sleep')).toBe(2000);
    expect(dollHeartTransitionMs('home', 'dnd')).toBe(400);
    expect(dollHeartTransitionMs('miss', 'dnd')).toBe(400);
    expect(dollHeartTransitionMs('dnd', 'home')).toBe(700);
    expect(dollHeartTransitionMs('sleep', 'miss')).toBe(300);
  });

  it('轻拍散光：多层错峰散出 + 外层拖尾衰减更慢，总时长内归零', () => {
    expect(PAT_SCATTER_LAYERS.length).toBeGreaterThanOrEqual(3);
    expect(PAT_SCATTER_DURATION_MS).toBe(2200);
    for (let layer = 0; layer < PAT_SCATTER_LAYERS.length; layer += 1) {
      expect(patScatterLayerGainAt(layer, 0, 0.5)).toBe(0);
      expect(patScatterLayerGainAt(layer, PAT_SCATTER_DURATION_MS, 0.5)).toBe(0);
      expect(patScatterLayerGainAt(layer, -100, 0.5)).toBe(0);
    }
    // 错峰：200ms 时内层已散出、外层未起。
    const innerEarly = patScatterLayerGainAt(0, 200, 0.5);
    const outerEarly = patScatterLayerGainAt(2, 200, 0.5);
    expect(innerEarly).toBeGreaterThan(0);
    expect(outerEarly).toBeLessThan(innerEarly);
    // 拖尾：1800ms 时仍有余光且外层强于内层（衰减更慢）。
    const innerTail = patScatterLayerGainAt(0, 1800, 0.5);
    const outerTail = patScatterLayerGainAt(2, 1800, 0.5);
    expect(innerTail).toBeGreaterThan(0);
    expect(outerTail).toBeGreaterThan(innerTail);
    // 呼吸氛围：同一时刻呼吸高位散光更亮。
    expect(patScatterLayerGainAt(1, 900, 1)).toBeGreaterThan(
      patScatterLayerGainAt(1, 900, 0),
    );
  });
});

describe('票04 大爱心渲染：羽化资产 / 无光环 / 同一时钟', () => {
  it('无光波圈元素，有三层散光 + 羽化心体', async () => {
    const view = await renderScreen();
    expect(view.getByTestId('doll-big-heart')).toBeTruthy();
    expect(view.queryByTestId('heart-ripple')).toBeNull();
    expect(view.queryByTestId('heart-halo')).toBeNull();
    for (let layer = 0; layer < 3; layer += 1) {
      expect(view.getByTestId(`heart-scatter-${layer}`)).toBeTruthy();
    }
    expect(view.getByTestId('heart-body')).toBeTruthy();
    // 双层呼吸：外层散光 + 内层亮核，均为羽化资产 tintColor 染色。
    expect(view.getByTestId('heart-feather-outer')).toBeTruthy();
    expect(
      flattenStyle(view.getByTestId('heart-feather-outer-image').props.style)
        .tintColor,
    ).toBe(SPEC_COLORS['在家']);
  });

  it('源码：预烘焙羽化资产 + tintColor、无白描边、无 ring/ripple', () => {
    const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');
    // 边界羽化靠资产 alpha（旧径向渐变截断已删），守夜轮廓渐变保留。
    expect(heart).toMatch(/heart-feathered\.png/);
    expect(heart).toMatch(/tintColor: color/);
    expect(heart).not.toMatch(/r="95%"/);
    expect(heart).toMatch(/stroke=\{`url\(#/);
    expect(heart).not.toMatch(/255,\s*255,\s*255/);
    expect(heart).not.toMatch(/ripple/i);
    expect(heart).not.toMatch(/\bring\b/i);
    // 呼吸缩放为真机反馈新口径（大小动态变化），不再禁止 scale。
    expect(heart).toMatch(/dollHeartBodyScaleAt\(gain\)/); // 小熊式：心体基本不动
    expect(heart).toMatch(/dollHeartGlowScaleAt\(gain\)/); // 光晕胀缩扩散
    expect(heart).not.toMatch(/borderWidth/);
    // 大爱心不自建呼吸时钟：无 withRepeat 循环，breath 由页面传入。
    expect(heart).not.toMatch(/withRepeat/);
  });

  it('同一呼吸时钟：全局 breathClock 单例，大爱心与灯点字面共用同一值', () => {
    const light = readFileSync(join(__dirname, '../app/doll/light.tsx'), 'utf8');
    // 票07：页面不自建时钟，取全局共享单例（与首页胶囊同一值同相位）。
    expect(light).not.toMatch(/const breath = useSharedValue/);
    expect(light).toMatch(/const breath = useDollBreathClock\(\)/);
    // 灯点（map 内一处）+ 大爱心（一处）都传 breath={breath}。
    expect(light.match(/breath=\{breath\}/g)?.length).toBeGreaterThanOrEqual(2);
    expect(light.match(/missProgress=\{missProgress\}/g)?.length).toBeGreaterThanOrEqual(2);
    expect(light.match(/brightness=\{brightnessShared\}/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it('状态切换大爱心色：真状态保持、守夜全黑轮廓、想念藕粉不保持选中', async () => {
    const view = await renderScreen();
    const heartColor = () =>
      flattenStyle(view.getByTestId('heart-feather-outer-image').props.style)
        .tintColor;
    for (const label of ['失联', '待配对']) {
      await fireEvent.press(view.getByLabelText(label));
      expect(heartColor()).toBe(SPEC_COLORS['在家']);
    }
    for (const label of ['在家', '出门', '睡前', '入睡']) {
      await fireEvent.press(view.getByLabelText(label));
      expect(heartColor()).toBe(SPEC_COLORS[label]);
    }
    // 入睡：心内三点已删（2026-12-12），余烬靠更暗更小。
    expect(view.queryByTestId('heart-ember')).toBeNull();
    await fireEvent.press(view.getByLabelText('守夜'));
    expect(heartColor()).toBe(SPEC_COLORS['守夜']);
    // 守夜全黑：散光全灭，只留渐变轮廓。
    for (let layer = 0; layer < 3; layer += 1) {
      expect(
        flattenStyle(view.getByTestId(`heart-scatter-${layer}`).props.style)
          .opacity,
      ).toBe(0);
    }
    expect(view.getByTestId('heart-outline')).toBeTruthy();
    await fireEvent.press(view.getByLabelText('守夜'));
    expect(heartColor()).toBe(SPEC_COLORS['入睡']);
    await fireEvent.press(view.getByLabelText('想念'));
    expect(heartColor()).toBe(SPEC_COLORS['想念']);
    expect(view.getByLabelText('想念').props.accessibilityState?.selected).toBe(false);
  });

  it('失联散点弱光 / 待配对全板呼吸（直接渲染范围映射）', async () => {
    const lost = await render(
      <HeartHarness state="lost" color={SPEC_COLORS['失联']} />,
    );
    expect(lost.getByTestId('heart-scattered-dots')).toBeTruthy();
    expect(lost.queryByTestId('heart-ember')).toBeNull();
    const lostScatter = flattenStyle(
      lost.getByTestId('heart-scatter-2').props.style,
    ).opacity as number;

    const idle = await render(
      <HeartHarness state="idle" color={SPEC_COLORS['待配对']} />,
    );
    expect(idle.queryByTestId('heart-scattered-dots')).toBeNull();
    const idleScatter = flattenStyle(
      idle.getByTestId('heart-scatter-2').props.style,
    ).opacity as number;
    // fixup：同亮度同呼吸相位峰值一致，只收窄光晕尺寸不压亮度。
    expect(lostScatter).toBeCloseTo(idleScatter, 6);
    expect(lostScatter).toBeGreaterThan(0);
  });

  it('轻拍传暖：只播本地散光当前状态色，不发想念', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('doll-big-heart'));
    await waitFor(() => {
      expect(view.getByText(/暖意散开了/)).toBeTruthy();
    });
    expect(
      flattenStyle(view.getByTestId('heart-feather-outer-image').props.style)
        .tintColor,
    ).not.toBe(SPEC_COLORS['想念']);
    expect(view.queryByTestId('heart-ripple')).toBeNull();
  });

  it('亮度滑条联动大爱心：调亮后心体不透明度增大', async () => {
    const view = await renderScreen();
    const before = flattenStyle(view.getByTestId('heart-body').props.style)
      .opacity as number;
    const slider = view.getByLabelText('灯效亮度');
    await fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    await fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    const after = flattenStyle(view.getByTestId('heart-body').props.style)
      .opacity as number;
    expect(after).toBeGreaterThan(before);
  });
});

describe('光晕修复批 大爱心边缘羽化（方案 A 预烘焙资产）', () => {
  it('资产双层呼吸、无阴影暗晕、无径向截断，守夜轮廓保留', () => {
    const heart = readFileSync(join(__dirname, '../doll/DollBigHeart.tsx'), 'utf8');
    expect(heart).toMatch(/heart-feathered\.png/);
    expect(heart).toMatch(/heart-feather-outer/);
    // 2026-12-12 新方向：心体为 3D 体积资产（按状态色预烘焙，不用 tint）。
    expect(heart).toMatch(/heart-3d-amber\.png/);
    expect(heart).not.toMatch(/tintColor: brightCore/);
    // 旧根因全删：r=95% 径向心体、宽描边晕、face 阴影暗晕。
    expect(heart).not.toMatch(/r="95%"/);
    expect(heart).not.toMatch(/strokeWidth=\{28\}/);
    expect(heart).not.toMatch(/shadowOpacity: 0\.28/);
    expect(heart).not.toMatch(/shadowRadius: 24/);
    // 守夜轮廓 / 散点保留；入睡三点已删。
    expect(heart).toMatch(/heart-outline/);
    expect(heart).toMatch(/heart-scattered-dots/);
    expect(heart).not.toMatch(/heart-ember/);
  });
});
