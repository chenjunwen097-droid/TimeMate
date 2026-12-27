import { expect, test } from '@jest/globals';
import { getHomeLampBadge, getHomeMood, getPearlHomeLayout } from '../src/theme/homeArtifact';

test('unbound lamps are identified as virtual on the light home screen', () => {
  const unbound = { binding: null, deviceStatus: 'offline', connectionStatus: 'disconnected' } as const;
  expect(getHomeLampBadge('light', unbound)).toBe('虚拟灯语');
  expect(getHomeLampBadge('light', { ...unbound, connectionStatus: 'connecting' })).toBe('虚拟灯语');
  expect(getHomeLampBadge('dark', unbound)).toBe('未绑定');
});

test('a real lamp must be bound, connected and online before displaying 已连接', () => {
  const lamp = {
    binding: { deviceId: 'doll', slot: 'A' },
    deviceStatus: 'online',
    connectionStatus: 'connected',
  } as const;
  expect(getHomeLampBadge('light', lamp)).toBe('已连接');
  expect(getHomeLampBadge('light', { ...lamp, binding: null })).toBe('虚拟灯语');
  expect(getHomeLampBadge('light', { ...lamp, deviceStatus: 'offline' })).toBe('未连接');
  expect(getHomeLampBadge('light', { ...lamp, connectionStatus: 'reconnecting' })).toBe('连接中');
});

test('the 伤心 status label uses the mist blue surface and dark blue text from A02', () => {
  expect(getHomeMood('heartbroken')).toEqual({ bg: '#D8EAF8', fg: '#3F6484' });
});

test.each([360, 390, 412])('home hero leaves room for the full caption at %i dp', (width) => {
  const layout = getPearlHomeLayout(width, 1, 749);
  const insideCard = width - 2 * 16 - 2;
  const textWidth = insideCard - 2 * layout.heroPadding - layout.heroGap - layout.heroArtWidth;
  expect(layout.stacked).toBe(false);
  expect(layout.heroArtWidth).toBeGreaterThanOrEqual(110);
  expect(layout.heroArtWidth).toBeLessThanOrEqual(126);
  expect(textWidth).toBeGreaterThanOrEqual('选一张照片和心情，分享你的状态'.length * 12);
});

test('at 200% text scale the text and illustration reflow instead of clipping', () => {
  expect(getPearlHomeLayout(390, 2, 749).stacked).toBe(true);
});

test('quick actions stack when the four-character label outgrows a half card', () => {
  expect(getPearlHomeLayout(360, 1.1, 600).stacked).toBe(true);
  expect(getPearlHomeLayout(375, 1.1, 600).stacked).toBe(false);
});

test('360×780 keeps both quick actions above the navigation at default text size', () => {
  const availableHeight = 780 - 40 - 78;
  const layout = getPearlHomeLayout(360, 1, availableHeight);
  // Header, two section headings, fixed status card and four 1dp glass rims.
  const fixed = 64 + 2 * 26 + 120 + 4 * 2;
  const contentHeight = fixed + layout.top + 4 * layout.sectionGap + 2 * layout.headingGap
    + layout.heroHeight + layout.noticeHeight + layout.quickHeight;
  expect(contentHeight).toBeLessThanOrEqual(availableHeight - 16);
  expect(layout.quickHeight + 2).toBeGreaterThanOrEqual(108);
});
