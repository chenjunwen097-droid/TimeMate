import { expect, jest, test } from '@jest/globals';
import { act } from 'react';
import { createRoot } from 'test-renderer';
import { PearlReflections } from '../src/components/PearlReflections';
import { MaMaiSheet } from '../src/components/conversation/MaMaiSheet';
import { ThemeContext } from '../src/theme';
import { WarmBackdrop } from '../src/components/Screen';

jest.mock('lucide-react-native', () => ({ X: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 40, bottom: 0 }) }));
jest.mock('react-native-svg', () => ({
  __esModule: true, default: 'svg', Path: 'path', G: 'g', Ellipse: 'ellipse', Rect: 'rect',
  Defs: 'defs', LinearGradient: 'linearGradient', RadialGradient: 'radialGradient', Stop: 'stop',
}));

test('dark glass varies the brightest corner across cards without flicker or flat painted strokes', async () => {
  const root = createRoot();
  const draw = () => act(async () => root.render(<>
    {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(seed =>
      <PearlReflections key={seed} seed={seed} mode="dark" radius={24} />)}
  </>));
  const rims = () => root.container.queryAll(node => node.props.testID === 'warm-reflections');
  const highlights = () => rims().map(rim => rim.queryAll(n => n.props.viewBox)
    .map(n => Number(n.props.opacity)));
  try {
    await draw();
    const before = highlights();
    expect(before).toHaveLength(8);
    for (const levels of before) expect(levels).toHaveLength(4);
    expect(new Set(before.map(levels => levels.indexOf(Math.max(...levels)))).size).toBeGreaterThan(1);
    for (const rim of rims()) {
      expect(rim.props.pointerEvents).toBe('none');
      const stops = rim.queryAll(n => n.props.stopColor);
      expect(stops.some(s => Number(s.props.stopOpacity) === 0)).toBe(true);
      expect(stops.some(s => /^#FF[BC][0-9A-F][4-9][0-9A-F]$/.test(s.props.stopColor))).toBe(true);
    }
    await draw();
    expect(highlights()).toEqual(before);
  } finally { await act(async () => root.unmount()); }
});

test('the amber lamp falls inside the upper corner, on the avatar side of MaMai only', async () => {
  const root = createRoot();
  try {
    for (const variant of ['default', 'chat', 'mamai'] as const) {
      await act(async () => root.render(<WarmBackdrop variant={variant} />));
      const lamp = root.container.queryAll(n => n.props.rx && n.props.ry)[0].props;
      expect(Number(lamp.cx)).toBeGreaterThan(0);
      expect(Number(lamp.cx)).toBeLessThan(390);
      expect(variant === 'mamai' ? Number(lamp.cx) : 390 - Number(lamp.cx)).toBeLessThan(65);
      expect(Number(lamp.cy)).toBeLessThan(95);
      expect(lamp.transform).toMatch(/rotate/);
    }
  } finally { await act(async () => root.unmount()); }
});

test('MaMai drawer reflections follow its own top-left light over a right-lit conversation', async () => {
  const root = createRoot();
  try {
    await act(async () => root.render(
      <ThemeContext.Provider value={{ mode: 'dark', setMode() {}, toggleMode() {} }}>
        <MaMaiSheet visible showHeader={false} onClose={jest.fn()}>
          <PearlReflections kind="reading" radius={18} mode="dark" />
        </MaMaiSheet>
      </ThemeContext.Provider>
    ));
    const corner = root.container.queryAll(n => n.props.viewBox === '0 0 84 28');
    expect(corner).toHaveLength(1);
    expect(corner[0].props.style).toMatchObject({ left: 0, top: 0 });
  } finally { await act(async () => root.unmount()); }
});
