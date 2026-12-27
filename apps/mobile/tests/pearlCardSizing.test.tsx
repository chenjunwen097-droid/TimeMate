import { afterEach, describe, expect, jest, test } from '@jest/globals';
import { act, type ComponentType } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { createRoot, type Root } from 'test-renderer';
import Editor from '../app/emotion/card';
import Preview from '../app/emotion/card-preview';
import { ThemeContext } from '../src/theme';

jest.mock('expo-router', () => ({ useRouter: () => ({}) }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAwareScrollView: require('react-native').ScrollView,
}));
jest.mock('../src/components', () => ({
  ...require('../src/components/Buttons'),
  Screen: require('react-native').View,
  LocalDemoBanner: () => null,
}));
jest.mock('../src/providers', () => ({
  useAuth: () => ({ tier: 'paired', user: { nickname: '一位名字特别长的旅行者', email: 'a@example.com' } }),
  useStatusCards: () => ({ draft: { emotion: 'cozy', note: '遇见了好天气', photoUrl: null } }),
}));

let root: Root;
async function open(Page: ComponentType, width = 320, fontScale = 2, mode: 'dark' | 'light' = 'light') {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 568, scale: 2, fontScale });
  root = createRoot();
  await act(async () => root.render(
    <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
      <Page />
    </ThemeContext.Provider>,
  ));
  return root.container;
}
afterEach(async () => {
  await act(async () => root.unmount());
  jest.restoreAllMocks();
});

test('the empty photo area can grow around the illustration and both hints at 200% text', async () => {
  const page = await open(Editor);
  const [slot] = page.queryAll(node => node.props.accessibilityLabel === '轻点添一张此刻照片');
  const style = StyleSheet.flatten(slot.props.style);
  expect(style.height).toBeUndefined();
  expect(style.minHeight).toBeGreaterThanOrEqual(176);
});

test.each([Editor, Preview])('%p lets a long signature wrap beside the avatar on a narrow phone', async Page => {
  const page = await open(Page);
  const [signature] = page.queryAll(node => node.children.includes('来自 '));
  expect(signature.children.join('')).toBe('来自 一位名字特别长的旅行者');
  expect(StyleSheet.flatten(signature.props.style).flexShrink).toBe(1);
  expect(signature.props.numberOfLines).toBeUndefined();
});

test.each([Editor, Preview])('%p centers the card column within the 600 dp reading width', async Page => {
  const page = await open(Page, 844, 1);
  const [scroll] = page.queryAll(node => node.props.contentContainerStyle != null);
  const column = StyleSheet.flatten(scroll.props.contentContainerStyle);
  expect(column.alignSelf).toBe('center');
  expect(column.maxWidth - 2 * column.paddingHorizontal).toBeLessThanOrEqual(600);
});

describe.each(['light', 'dark'] as const)('%s picker', mode => {
  test.each([
    [320, 1.6], [320, 2], [360, 2], [390, 1], [390, 2],
  ])('all 12 mood labels fit at %i dp and %sx text', async (width, scale) => {
    const page = await open(Editor, width, scale, mode);
    const choices = page.queryAll(node => node.props.accessibilityState?.selected != null);
    expect(choices).toHaveLength(12);
    for (const choice of choices) {
      const cell = StyleSheet.flatten(choice.props.style);
      const cellWidth = (width - 36) * parseFloat(cell.width) / 100;
      const spaceForText = cellWidth - 2 * (cell.paddingHorizontal + cell.borderWidth);
      // Each label is two full-width 11 sp characters, including the selected one.
      expect(spaceForText).toBeGreaterThanOrEqual(22 * scale);
      if (width === 390) expect(Math.floor((width - 36) / cellWidth)).toBe(6);
    }
  });
});
