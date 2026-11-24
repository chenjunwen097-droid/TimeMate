import { render } from '@testing-library/react-native';
import { createElement } from 'react';
import { Keyboard, Text } from 'react-native';

import {
  composerBottomPadding,
  estimateDeviceKeyboardHeight,
  manualKeyboardPadding,
  panelHeightFromKeyboard,
  useKeyboardMetrics,
} from '@/components/keyboardOverlap';

function MetricsHarness() {
  const state = useKeyboardMetrics();
  return createElement(
    Text,
    { testID: 'metrics-state' },
    JSON.stringify(state),
  );
}

describe('keyboard overlap', () => {
  it('uses the measured keyboard height only to size switchable panels', () => {
    expect(panelHeightFromKeyboard(240)).toBe(240);
    expect(panelHeightFromKeyboard(330)).toBe(330);
    expect(panelHeightFromKeyboard(null)).toBe(estimateDeviceKeyboardHeight());
  });

  it('keeps only the bottom safe area under the composer', () => {
    expect(composerBottomPadding(34)).toBe(34);
    expect(composerBottomPadding(0)).toBe(8);
    expect(composerBottomPadding(21)).toBe(21);
  });

  it('uses the measured Android keyboard height so different devices move the composer by their own amount', () => {
    expect(manualKeyboardPadding('android', true, 760)).toBe(760);
    expect(manualKeyboardPadding('android', true, 1048)).toBe(1048);
    expect(manualKeyboardPadding('android', false, 1048)).toBe(0);
    expect(manualKeyboardPadding('ios', true, 336)).toBe(0);
  });

  it('falls back cleanly when Keyboard.metrics and scheduleLayoutAnimation are missing (e.g. web)', async () => {
    const originalMetrics = Keyboard.metrics;
    const originalSchedule = Keyboard.scheduleLayoutAnimation;
    Object.defineProperty(Keyboard, 'metrics', {
      value: undefined,
      configurable: true,
    });
    Object.defineProperty(Keyboard, 'scheduleLayoutAnimation', {
      value: undefined,
      configurable: true,
    });

    try {
      const screen = await render(createElement(MetricsHarness));
      expect(JSON.parse(screen.getByTestId('metrics-state').props.children)).toEqual({
        visible: false,
        height: null,
        lastHeight: null,
        panelHeight: estimateDeviceKeyboardHeight(),
      });
    } finally {
      Object.defineProperty(Keyboard, 'metrics', {
        value: originalMetrics,
        configurable: true,
      });
      Object.defineProperty(Keyboard, 'scheduleLayoutAnimation', {
        value: originalSchedule,
        configurable: true,
      });
    }
  });
});
