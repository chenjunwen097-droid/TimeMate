import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import DollLightScreen from '@/app/doll/light';
import {
  heartBodyOpacityFor,
  heartHaloOpacityFor,
  heartHaloScaleFor,
  heartPatScaleAt,
  heartRippleOpacityAt,
  heartRippleScaleAt,
} from '@/components/doll/glowingHeart';
import { DollProvider } from '@/doll/DollProvider';
import { ThemeProvider } from '@/theme/ThemeContext';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

/** 说明书 8 态色值（v5 票03 独立真源：spec 修正表）。 */
const SPEC_COLORS: Record<string, string> = {
  '在家': '#FFB067',
  '出门': '#6FCB9A',
  '睡前': '#7C9FD6',
  '入睡': '#FFB067',
  '想念': '#FF9AB0',
  '失联': '#585858',
  '待配对': '#FFB067',
  '守夜': '#000000',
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

describe('玩偶灯语大爱心（v4 票07）', () => {
  it('无技术副标题、无 5×5 点阵，单颗大爱心光效居中', async () => {
    const view = await renderScreen();
    expect(view.getByText('玩偶灯语')).toBeTruthy();
    expect(view.queryByText(/WS2812/)).toBeNull();
    expect(view.queryByText(/5×5/)).toBeNull();
    expect(view.queryByLabelText(/点阵/)).toBeNull();
    expect(view.getByTestId('doll-glowing-heart')).toBeTruthy();
    expect(view.getByTestId('heart-halo')).toBeTruthy();
    expect(view.getByTestId('heart-body')).toBeTruthy();
    expect(view.queryByTestId('heart-glass-highlight')).toBeNull();
    expect(view.getByTestId('heart-ripple')).toBeTruthy();
    // v4 fixup B：左上玻璃高光椭圆与小白点已删（截图呈两个白色圈圈）；
    // 心尖底部不得有横椭圆内反射。只剩 Halo 椭圆（cy 118）。
    type JsonNode = {
      props?: Record<string, unknown>;
      children?: (JsonNode | string)[] | null;
    };
    const collectEllipses = (node: JsonNode | string | null, out: JsonNode[]) => {
      if (!node || typeof node === 'string') return;
      if (node.props?.cy != null && node.props?.rx != null) out.push(node);
      node.children?.forEach((child) => collectEllipses(child, out));
    };
    const ellipses: JsonNode[] = [];
    collectEllipses(view.toJSON() as JsonNode | null, ellipses);
    // 只剩 Halo 类椭圆（cy>=118），左上高光（cy 48/60）与心尖底部椭圆均无。
    const numericEllipses = ellipses.filter(
      (node) => typeof node.props?.cy === 'number',
    );
    expect(numericEllipses.length).toBeGreaterThan(0);
    expect(
      numericEllipses.every((node) => Number(node.props?.cy) >= 118),
    ).toBe(true);
  });

  it('真状态/想念/守夜切换大爱心色，失联/待配对不可选（v5 票03）', async () => {
    const view = await renderScreen();
    const rippleColor = () =>
      flattenStyle(view.getByTestId('heart-ripple').props.style).borderColor;
    // 系统态不可选：点按不改大爱心（初始在家）。
    for (const label of ['失联', '待配对']) {
      await fireEvent.press(view.getByLabelText(label));
      expect(rippleColor()).toBe(SPEC_COLORS['在家']);
    }
    // 4 真状态可选并保持。
    for (const label of ['在家', '出门', '睡前', '入睡']) {
      await fireEvent.press(view.getByLabelText(label));
      // 光波环描边色 = 大爱心当前状态色（与心体/Halo 渐变同源 color）。
      expect(rippleColor()).toBe(SPEC_COLORS[label]);
    }
    // 守夜是开关：开启全黑，关回入睡。
    await fireEvent.press(view.getByLabelText('守夜'));
    expect(rippleColor()).toBe(SPEC_COLORS['守夜']);
    await fireEvent.press(view.getByLabelText('守夜'));
    expect(rippleColor()).toBe(SPEC_COLORS['入睡']);
    // 想念是事件：亮藕粉但不保持选中（8s 回原状态在票03 测试验）。
    await fireEvent.press(view.getByLabelText('想念'));
    expect(rippleColor()).toBe(SPEC_COLORS['想念']);
    expect(
      view.getByLabelText('想念').props.accessibilityState?.selected,
    ).toBe(false);
  });

  it('轻拍大爱心触发传暖反馈', async () => {
    const view = await renderScreen();
    await fireEvent.press(view.getByTestId('doll-glowing-heart'));
    await waitFor(() => {
      expect(view.getByText(/已轻拍传暖/)).toBeTruthy();
    });
  });

  it('亮度滑块调亮时大爱心光晕不透明度实时增大', async () => {
    const view = await renderScreen();
    const before = flattenStyle(view.getByTestId('heart-halo').props.style)
      .opacity as number;
    const slider = view.getByLabelText('灯效亮度');
    await fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    await fireEvent(slider, 'accessibilityAction', {
      nativeEvent: { actionName: 'increment' },
    });
    const after = flattenStyle(view.getByTestId('heart-halo').props.style)
      .opacity as number;
    expect(after).toBeGreaterThan(before);
  });
});

describe('大爱心纯函数：轻拍 / 光波 / 亮度联动', () => {
  it('轻拍 scale 1.0 → 1.12（300ms 峰值保持）→ 2200ms 回 1.0', () => {
    expect(heartPatScaleAt(null)).toBe(1);
    expect(heartPatScaleAt(0)).toBe(1);
    expect(heartPatScaleAt(150)).toBeGreaterThan(1);
    expect(heartPatScaleAt(150)).toBeLessThan(1.12);
    expect(heartPatScaleAt(300)).toBeCloseTo(1.12, 6);
    expect(heartPatScaleAt(500)).toBeCloseTo(1.12, 6);
    expect(heartPatScaleAt(1450)).toBeGreaterThan(1);
    expect(heartPatScaleAt(1450)).toBeLessThan(1.12);
    expect(heartPatScaleAt(2200)).toBe(1);
  });

  it('光波扩散并淡出，无脉冲时不可见', () => {
    expect(heartRippleOpacityAt(null)).toBe(0);
    expect(heartRippleScaleAt(null)).toBe(1);
    expect(heartRippleOpacityAt(0)).toBeGreaterThan(0);
    expect(heartRippleScaleAt(600)).toBeGreaterThan(heartRippleScaleAt(0));
    expect(heartRippleOpacityAt(600)).toBeLessThan(heartRippleOpacityAt(0));
    expect(heartRippleOpacityAt(1200)).toBe(0);
    expect(heartRippleOpacityAt(2200)).toBe(0);
  });

  it('亮度联动：心体与光晕随亮度单调增，呼吸与轻拍再叠加', () => {
    expect(heartBodyOpacityFor(10, 1, null)).toBeLessThan(
      heartBodyOpacityFor(68, 1, null),
    );
    expect(heartBodyOpacityFor(68, 1, null)).toBeLessThan(
      heartBodyOpacityFor(100, 1, null),
    );
    expect(heartBodyOpacityFor(68, 0, null)).toBeLessThan(
      heartBodyOpacityFor(68, 1, null),
    );
    expect(heartHaloOpacityFor(10, 1, null)).toBeLessThan(
      heartHaloOpacityFor(100, 1, null),
    );
    expect(heartHaloScaleFor(10, 1, null)).toBeLessThan(
      heartHaloScaleFor(100, 1, null),
    );
    expect(heartHaloOpacityFor(68, 1, 300)).toBeGreaterThan(
      heartHaloOpacityFor(68, 1, null),
    );
    // 最暗档心体仍可见（不黑成剪影），最亮不超 1。
    expect(heartBodyOpacityFor(10, 0, null)).toBeGreaterThan(0.2);
    expect(heartBodyOpacityFor(100, 1, 300)).toBeLessThanOrEqual(1);
  });
});
