import { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AmberReflections } from './AmberReflections';

// Each crescent follows the 24-unit corner and returns along a shallower
// curve. Keep the widest part on the bend and both tips free of strokes.
const arcs = [
  'M0.36 19.83A24 24 0 0 1 24 0H32C20 0.5 8 7.8 0.36 19.83Z',
  'M1.45 15.79A24 24 0 0 1 24 0H31C21 0.6 11 6.7 1.45 15.79Z',
  'M0.82 17.79A24 24 0 0 1 24 0H29C17.5 1.5 6.5 8.8 0.82 17.79Z',
  'M3.22 12A24 24 0 0 1 24 0H32C23 0.4 13.5 5.35 3.22 12Z',
] as const;

const corners = [
  { top: 0, left: 0, transform: undefined },
  { bottom: 0, right: 0, transform: 'translate(32 24) scale(-1 -1)' },
  { top: 0, right: 0, transform: 'translate(32 0) scale(-1 1)' },
  { bottom: 0, left: 0, transform: 'translate(0 24) scale(1 -1)' },
] as const;

// Opposite corners catch more light. The other two are softer on large cards.
const patterns = [[2, 1, 0, 3], [1, 2, 3, 0], [0, 3, 2, 1], [3, 0, 1, 2]];

interface Props {
  radius: number;
  kind?: 'card' | 'bubble' | 'control' | 'reading';
  seed?: string;
  mode?: 'light' | 'dark';
  tint?: string;
}

export const PearlReflections = memo(function PearlReflections({ radius, kind = 'card', seed, mode, tint }: Props) {
  // Stable through rerenders and typing. Virtualized messages use their own id.
  const id = useId();
  if (mode === 'dark') {
    return <AmberReflections id={id} radius={radius} kind={kind} seed={seed} tint={tint} />;
  }
  let index = 0;
  for (const char of seed ?? id) index = (index * 31 + char.charCodeAt(0)) % patterns.length;
  const inset = kind === 'card' ? 2 : 1.5;
  const size = radius - 1 - inset;
  if (size < 6) return null;
  const reverse = index >= 2;
  const litCorners = kind === 'card' ? corners : reverse ? corners.slice(2) : corners.slice(0, 2);
  return (
    <View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="pearl-reflections"
      style={[styles.layer, { borderRadius: size, margin: inset }]}
    >
      {kind === 'bubble' && <View style={[styles.line, { borderRadius: size }]} />}
      {litCorners.map(({ transform, ...position }, i) => {
        const strong = (i < 2) !== reverse;
        const opacity = kind === 'card' ? (strong ? 0.9 : 0.72) : kind === 'control' ? 0.65 : 0.85;
        const d = arcs[patterns[index][i]];
        return (
          <Svg
            key={i}
            width={size * 32 / 24}
            height={size}
            viewBox="0 0 32 24"
            style={{ position: 'absolute', ...position }}
            opacity={opacity}
            pointerEvents="none"
          >
            <Path d={d} transform={transform} fill="white" />
          </Svg>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, overflow: 'hidden' },
  line: { ...StyleSheet.absoluteFill, borderWidth: 0.8, borderColor: 'rgba(255,255,255,0.39)' },
});
