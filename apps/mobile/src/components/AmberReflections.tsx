import { createContext, memo, useContext, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

export const WarmLightSide = createContext<'left' | 'right'>('right');

const corners = [
  { position: { left: 0, top: 0 }, transform: undefined },
  { position: { right: 0, top: 0 }, transform: 'translate(84 0) scale(-1 1)' },
  { position: { left: 0, bottom: 0 }, transform: 'translate(0 28) scale(1 -1)' },
  { position: { right: 0, bottom: 0 }, transform: 'translate(84 28) scale(-1 -1)' },
] as const;

// Upper left, upper right, lower left, lower right. The opposite edge also
// catches light through the glass, at a different point on its curve.
const reflections = [
  [1, 0.88, 0.63, 0.96],
  [0.92, 1, 0.81, 0.70],
  [0.97, 0.74, 0.59, 1],
  [1, 0.82, 0.91, 0.62],
] as const;
const peaks = [0.37, 0.56, 0.25, 0.46, 0.31, 0.63, 0.42, 0.22];
const outer = 'M0.65 27V24A23.35 23.35 0 0 1 24 0.65H84';
const inner = 'M3 27V24A21 21 0 0 1 24 3H84';

interface Props {
  id: string;
  radius: number;
  kind: 'card' | 'control' | 'bubble' | 'reading';
  seed?: string;
  tint?: string;
}

export function AmberReflections({ id, seed, radius, kind, tint }: Props) {
  const left = useContext(WarmLightSide) === 'left';
  if (radius < 7) return null;
  let hash = 0;
  for (const c of seed ?? id) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  const pattern = reflections[hash % reflections.length];
  const card = kind === 'card';
  const reading = kind === 'reading';
  const bubble = kind === 'bubble';
  const prefix = 'glint' + id.replace(/[^a-zA-Z0-9]/g, '');
  const scale = radius / 24;
  const hot = tint ? '#F5FBFF' : '#FFF8E6';
  const edge = tint ?? '#FFBE66';
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants" testID="warm-reflections"
      style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      {corners.map(({ position, transform }, i) => {
        // Long text only gets one short reflection. Small controls have a
        // diagonal pair. Avoid painting a full luminous frame around a chat.
        if (reading && i !== (left ? 0 : 1)) return null;
        if (!card && !reading && i !== 0 && i !== 3) return null;
        const slot = left ? i ^ 1 : i;
        const peak = peaks[(hash + slot * 3) % peaks.length];
        const centre = Math.max(7, peak * 90 - 12);
        const opacity = card ? pattern[slot] : reading ? 0.96
          : (bubble ? 0.77 : 1) * (i === 0 ? 1 : 0.95);
        const gradient = prefix + i;
        const paint = 'url(#' + gradient + ')';
        return (
          <Svg key={i} width={84 * scale} height={28 * scale} viewBox="0 0 84 28"
            opacity={opacity} pointerEvents="none" style={{ position: 'absolute', ...position }}>
            <Defs>
              <LinearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="0" y1="24" x2="72" y2="-12">
                <Stop offset="0" stopColor={edge} stopOpacity="0" />
                <Stop offset={peak * 0.55} stopColor={edge} stopOpacity="0.48" />
                <Stop offset={peak} stopColor={hot} />
                <Stop offset={peak + 0.09} stopColor={hot} stopOpacity="0.9" />
                <Stop offset={peak + (card ? 0.24 : 0.18)} stopColor={edge} stopOpacity="0.38" />
                <Stop offset={card ? 1 : peak + 0.29} stopColor={edge} stopOpacity="0" />
              </LinearGradient>
              {card && (
                <RadialGradient id={gradient + 'soft'} cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={tint ?? '#FFB55B'} stopOpacity="0.48" />
                  <Stop offset="0.48" stopColor={tint ?? '#FFAB4D'} stopOpacity="0.15" />
                  <Stop offset="1" stopColor={edge} stopOpacity="0" />
                </RadialGradient>
              )}
            </Defs>
            <G transform={transform} fill="none">
              {card && <Ellipse cx={centre} cy={centre < 14 ? 5 : 1} rx={Math.min(32, centre + 12)} ry={13}
                fill={'url(#' + gradient + 'soft)'} />}
              <Path d={outer} stroke={paint} strokeWidth={card ? 10 : 7} strokeOpacity={0.08} />
              <Path d={outer} stroke={paint} strokeWidth={card ? 6 : 4} strokeOpacity={0.18} />
              <Path d={outer} stroke={paint} strokeWidth={(bubble ? 1.2 : 1.5) / scale} />
              {card && <Path d={inner} stroke={paint} strokeWidth={1.1 / scale} strokeOpacity={0.94} />}
            </G>
          </Svg>
        );
      })}
    </View>
  );
}

// The broad reflection is under the content. Its centre stays near the
// light-facing corner, while the fine specular edges can move independently.
export const GlassLight = memo(function GlassLight({ tint }: { tint?: string }) {
  const left = useContext(WarmLightSide) === 'left';
  const id = 'glass' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const color = tint ?? '#FFBB85';
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none"
      style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={tint ? 0.19 : 0.39} />
          <Stop offset="0.38" stopColor={color} stopOpacity={tint ? 0.075 : 0.135} />
          <Stop offset="1" stopColor={color} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx={left ? 3 : 97} cy="-5" rx="74" ry="42" transform={left ? 'rotate(35 3 -5)' : 'rotate(-35 97 -5)'}
        fill={'url(#' + id + ')'} />
    </Svg>
  );
});
