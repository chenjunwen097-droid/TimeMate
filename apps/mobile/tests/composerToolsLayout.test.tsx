import { expect, jest, test } from '@jest/globals';
import { act } from 'react';
import { StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import { MessageComposer } from '../src/components/composer';
import { ThemeContext } from '../src/theme';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-secure-store', () => ({ getItemAsync: async () => null }));
jest.mock('expo-audio', () => ({ RecordingPresets: {}, useAudioRecorder: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardController: { dismiss: () => {} },
  useReanimatedKeyboardAnimation: () => ({ height: { value: 0 }, progress: { value: 0 } }),
}));
jest.mock('react-native-reanimated', () => ({
  Easing: { out: (curve: unknown) => curve },
  createAnimatedComponent: (view: unknown) => view,
  useSharedValue: (value: number) => ({ value }),
  useAnimatedStyle: () => ({}),
  useAnimatedReaction: () => {},
  withTiming: (value: number) => value,
}));
jest.mock('react-native-gesture-handler', () => {
  const pan = new Proxy({}, { get: () => () => pan });
  return { Gesture: { Pan: () => pan } };
});

test.each(['light', 'dark'] as const)('%s chat tools share the scrollable panel in two equal rows and columns', async mode => {
  const root = createRoot();
  try {
    await act(async () => root.render(
      <ThemeContext.Provider value={{ mode, setMode() {}, toggleMode() {} }}>
        <MessageComposer value="" onChangeText={jest.fn()} onSendText={jest.fn()} />
      </ThemeContext.Provider>,
    ));
    const [toggle] = root.container.queryAll(node => node.props.accessibilityLabel === '工具面板');
    await act(async () => toggle.props.onClick({ currentTarget: toggle, target: toggle }));

    const [panel] = root.container.queryAll(node => node.props.nestedScrollEnabled);
    const tools = panel.queryAll(node => node.props.accessibilityRole === 'button');
    expect(tools.map(node => node.props.accessibilityLabel)).toEqual(['相册', '拍照', '文件', '双边沟通']);
    const grid = StyleSheet.flatten(panel.props.contentContainerStyle);
    expect(grid.flexGrow).toBe(1);
    expect(grid.gap).toBeGreaterThan(0);
    const rows = [...new Set(tools.map(node => node.parent!))];
    expect(rows.length).toBe(2);
    for (const row of rows) {
      expect(row.children).toHaveLength(2);
      expect(StyleSheet.flatten(row.props.style)).toMatchObject({
        flexDirection: 'row', flexGrow: 1, gap: grid.gap,
      });
    }
    for (const tool of tools) {
      expect(StyleSheet.flatten(tool.props.style)).toMatchObject({
        flex: 1, alignItems: 'center', justifyContent: 'center',
      });
    }
  } finally {
    await act(async () => root.unmount());
  }
}, 20000);
