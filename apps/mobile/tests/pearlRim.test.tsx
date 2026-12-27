import { expect, jest, test } from '@jest/globals';
import { act } from 'react';
import { StyleSheet, View } from 'react-native';
import { createRoot } from 'test-renderer';
import { GlassSurface } from '../src/components/GlassSurface';
import { PrimaryButton, SecondaryButton } from '../src/components/Buttons';

jest.mock('lucide-react-native', () => ({ ChevronLeft: () => null }));
jest.mock('expo-blur', () => ({ BlurView: require('react-native').View }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: require('react-native').View }));

test('light cards vary the corner reflections, keep them steady and leave content interactive', async () => {
  const root = createRoot();
  const cards = (radius: number) => <>
    <GlassSurface mode="light" borderRadius={radius} />
    <GlassSurface mode="light" borderRadius={radius} />
    <GlassSurface mode="light" level="L1" />
    <GlassSurface mode="light" opaque />
    <GlassSurface mode="light" glassHighlight={false} />
    <GlassSurface mode="dark" />
  </>;
  const rims = () => root.container.queryAll(node => node.props.testID === 'pearl-reflections');
  try {
    await act(async () => root.render(cards(24)));
    const first = rims();
    expect(first).toHaveLength(2);
    for (const rim of first) {
      expect(rim.props.pointerEvents).toBe('none');
      expect(rim.props.accessibilityElementsHidden).toBe(true);
    }
    const highlights = () => rims().map(rim => rim.queryAll(n => n.props.d).map(n => n.props.d));
    const before = highlights();
    expect(new Set(before[0]).size).toBe(4);
    expect(before[0]).not.toEqual(before[1]);
    await act(async () => root.render(cards(25)));
    expect(highlights()).toEqual(before);
  } finally {
    await act(async () => root.unmount());
  }
}, 20000);

test('the light card paints its reflections behind the contents', async () => {
  const root = createRoot();
  try {
    await act(async () => root.render(
      <GlassSurface mode="light"><View testID="photo" /></GlassSurface>,
    ));
    expect(root.container.queryAll(node => ['photo', 'pearl-reflections'].includes(node.props.testID))
      .map(node => node.props.testID)).toEqual(['pearl-reflections', 'photo']);
  } finally {
    await act(async () => root.unmount());
  }
}, 20000);

test('enabled light buttons keep two glass corners clear of the label', async () => {
  const root = createRoot();
  try {
    await act(async () => root.render(<>
      <PrimaryButton mode="light" label="确定" />
      <SecondaryButton mode="light" label="取消" />
      <PrimaryButton mode="dark" label="发送" />
      <PrimaryButton mode="light" label="不可用" disabled />
      <SecondaryButton mode="light" label="浮动" opaqueFace />
    </>));
    const controls = root.container.queryAll(node => node.props.accessibilityRole === 'button');
    const highlights = controls.map(control => control.queryAll(node =>
      node.props.testID === 'pearl-reflections',
    ).flatMap(rim => rim.queryAll(node => node.props.d)).length);
    expect(highlights).toEqual([2, 2, 0, 0, 0]);
  } finally {
    await act(async () => root.unmount());
  }
}, 20000);

test.each(['dark', 'light'] as const)('%s invitation cards clip blur and fill to their 21dp inner corners', async mode => {
  const root = createRoot();
  try {
    await act(async () => root.render(<GlassSurface mode={mode} borderRadius={22} />));
    const backdrops = root.container.queryAll(node => node.props.intensity != null || node.props.colors != null);
    expect(backdrops.map(node => StyleSheet.flatten(node.props.style).borderRadius)).toEqual([21, 21]);
  } finally {
    await act(async () => root.unmount());
  }
}, 20000);
