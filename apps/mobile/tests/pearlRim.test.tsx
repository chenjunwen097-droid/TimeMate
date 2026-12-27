import { expect, test } from '@jest/globals';
import { act } from 'react';
import { createRoot } from 'test-renderer';
import { GlassSurface } from '../src/components/GlassSurface';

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
    expect(before[0]).not.toEqual(before[1]);
    await act(async () => root.render(cards(25)));
    expect(highlights()).toEqual(before);
  } finally {
    await act(async () => root.unmount());
  }
}, 20000);
