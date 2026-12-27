import { afterEach, expect, jest, test } from '@jest/globals';
import { act } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { createRoot } from 'test-renderer';
import { IdentityHeading } from '../src/components/identity/IdentityLayout';
import { ThemeContext } from '../src/theme';

jest.mock('react-native-svg/filter-image', () => ({ FilterImage: 'filtered-image' }));
jest.mock('react-native-keyboard-controller', () => ({}));
afterEach(() => { jest.restoreAllMocks(); });

test.each(['android', 'web', 'ios'] as const)('%s only brightens MaMai in dark mode', async os => {
  jest.replaceProperty(Platform, 'OS', os);
  const root = createRoot();
  await act(async () => root.render(<>
    <ThemeContext.Provider value={{ mode: 'dark', setMode() {}, toggleMode() {} }}>
      <IdentityHeading title="麦麦" art="mamai" />
      <IdentityHeading title="伴侣" art="couple" />
    </ThemeContext.Provider>
    <ThemeContext.Provider value={{ mode: 'light', setMode() {}, toggleMode() {} }}>
      <IdentityHeading title="麦麦" art="mamai" />
    </ThemeContext.Provider>
  </>));
  const images = root.container.queryAll(node => node.props.resizeMode === 'contain');
  const [dark, couple, light] = images.map(node => StyleSheet.flatten(node.props.style));
  const filters = images.map(node => node.props.filters);
  await act(async () => root.unmount());
  if (os === 'ios') {
    // Stable iOS builds do not enable the SwiftUI view filters.
    expect(filters[0]?.[0]).toMatchObject({ name: 'feColorMatrix', type: 'matrix' });
    const matrix = filters[0][0].values;
    for (const index of [0, 6, 12]) expect(matrix[index]).toBeGreaterThan(1);
    expect(matrix.slice(15)).toEqual([0, 0, 0, 1, 0]);
    expect(filters[0][1]).toMatchObject({ type: 'saturate', values: [1.14] });
    expect(filters.slice(1)).toEqual([undefined, undefined]);
  } else {
    expect(dark.filter).toContain('brightness(1.035) saturate(1.14)');
    if (os === 'web') expect(dark.filter).toContain('drop-shadow(0px 0px 3px #FFA93829)');
  }
  expect(dark.tintColor).toBeUndefined();
  expect([dark.width, dark.height]).toEqual([light.width, light.height]);
  for (const art of [couple, light]) {
    expect(art.filter).toBeUndefined();
    expect(art.shadowOpacity).toBeUndefined();
  }
});
