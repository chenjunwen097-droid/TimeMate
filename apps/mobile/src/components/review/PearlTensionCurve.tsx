import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { LockKeyhole, TrendingUp } from 'lucide-react-native';
import type { ReviewCurvePoint } from '../../contracts/conflictReview';
import { getBandYRatio, REVIEW_PIN_LABELS } from '../../state/guardReview';
import { PEARL_GLOW_TOKENS, useThemeMode, useThemeTokens } from '../../theme';
import { warmGlass } from '../../theme/warmGlass';
import { GlassSurface } from '../GlassSurface';
import type { TensionCurveChartProps } from './TensionCurveChart';

const HEIGHT = 116;
const GOLD = '#E68A20';
const BLUE = '#42739C';
const SEGMENT_ACTIVE_GRADIENT = ['#FFF2D6', '#FFE3A3', '#FFD077'] as const;
const LIGHT_BANDS = [
  { name: '紧绷', bg: '#F3DAD4', fg: '#8A4D45' },
  { name: '波动', ...PEARL_GLOW_TOKENS.mood.worry },
  { name: '平稳', ...PEARL_GLOW_TOKENS.mood.calm },
];

const { color } = warmGlass;
const DARK_BANDS = [
  { name: '紧绷', bg: color.tensionBand, fg: color.textPrimary },
  { name: '波动', bg: color.attentionBand, fg: color.honeyTop },
  { name: '平稳', bg: color.calmBand, fg: color.mintText },
];

function elapsed(seconds: number) {
  const two = (n: number) => String(n).padStart(2, '0');
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const clock = two(hours) + ':' + two(minutes);
  return seconds % 60 ? clock + ':' + two(seconds % 60) : clock;
}

// All curves, marks and ticks share the same clock, including irregular samples.
export function reviewTimeScale(durationSec: number, width: number, fontScale = 1) {
  const x = (seconds: number) => durationSec > 0 ? width * seconds / durationSec : width / 2;
  const step = durationSec % 60 === 0 ? 60 : 1;
  // Leave room for both end labels, including seconds on irregular recordings.
  const labelWidth = (step === 60 ? 33 : 52) * fontScale;
  const intervals = Math.max(1, Math.floor(width / (labelWidth + 6)) - 1);
  const count = Math.min(step === 60 && width >= 200 ? 3 : 2, intervals, durationSec / step);
  const ticks = Array.from({ length: count + 1 }, (_, index) =>
    count ? Math.round((durationSec / step) * index / count) * step : 0,
  );
  return { x, ticks, labelWidth };
}

function CurvePath({
  series, x, stroke, dashed = false,
}: { series: ReviewCurvePoint[]; x: (seconds: number) => number; stroke: string; dashed?: boolean }) {
  const points = series.map(p => ({ x: x(p.offsetSec), y: HEIGHT * getBandYRatio(p.band) }));
  if (points.length < 2) {
    return points.length ? <Circle cx={points[0].x} cy={points[0].y} r={3} fill={stroke} /> : null;
  }
  // Monotone cubic interpolation through measured times. Slopes are zero at
  // extrema and on flat stretches, so curves never overshoot recorded bands.
  const slopes = points.slice(1).map((p, i) =>
    p.x > points[i].x ? (p.y - points[i].y) / (p.x - points[i].x) : 0,
  );
  const tangent = (index: number) => {
    const before = slopes[index - 1];
    const after = slopes[index];
    return before * after > 0 ? 2 * before * after / (before + after) : 0;
  };
  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = (b.x - a.x) / 3;
    path += ` C ${a.x + dx} ${a.y + tangent(i - 1) * dx} ${b.x - dx} ${b.y - tangent(i) * dx} ${b.x} ${b.y}`;
  }
  return <Path d={path} stroke={stroke} strokeWidth={2} strokeDasharray={dashed ? '5 4' : undefined} fill="none" />;
}

export function PearlTensionCurve({
  combined, myPerspective, partnerPerspective, canViewDualSeries, viewMode, onChangeViewMode,
  onRequestDualUnlock, selectedPointId, onSelectPoint, durationSec,
}: TensionCurveChartProps & { durationSec: number }) {
  const tokens = useThemeTokens();
  const dark = useThemeMode() === 'dark';
  const bands = dark ? DARK_BANDS : LIGHT_BANDS;
  const curve = dark ? color.honeyTop : GOLD;
  const marker = dark ? color.honey : GOLD;
  const [width, setWidth] = useState(0);
  const dual = canViewDualSeries && viewMode === 'dual';
  const valid = (points: ReviewCurvePoint[] | null) => (points ?? []).filter(
    p => Number.isSafeInteger(p.offsetSec) && p.offsetSec >= 0 && getBandYRatio(p.band) !== undefined,
  );
  const all = valid(combined);
  const mine = dual ? valid(myPerspective) : [];
  const partner = dual ? valid(partnerPerspective) : [];
  const pins = all.filter(p => p.pinType);
  const last = Math.max(
    Number.isSafeInteger(durationSec) ? durationSec : 0, 0,
    ...[...all, ...mine, ...partner].map(p => p.offsetSec),
  );
  const { fontScale } = useWindowDimensions();
  const { x, ticks, labelWidth } = reviewTimeScale(last, width, fontScale);
  const tickWidth = Math.min(width / 2 + 6, Math.max(56, labelWidth));

  return (
    <>
      <GlassSurface borderRadius={26} contentStyle={styles.segmented}>
        {(['combined', 'dual'] as const).map(mode => {
          const active = (mode === 'dual') === dual;
          const locked = mode === 'dual' && !canViewDualSeries;
          const foreground = dark && active ? tokens.ctaText : tokens.textPrimary;
          return (
            <Pressable
              key={mode}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              aria-pressed={active}
              onPress={() => locked ? onRequestDualUnlock() : onChangeViewMode(mode)}
              style={styles.selector}
            >
              {active ? (
                <LinearGradient
                  colors={dark ? tokens.ctaGradient : SEGMENT_ACTIVE_GRADIENT}
                  style={[styles.fill, dark && { borderColor: color.rimSpecular }]}
                />
              ) : null}
              <View style={styles.tabLine}>
                {locked ? <LockKeyhole size={14} color={tokens.textSecondary} /> :
                  <TrendingUp size={16} color={foreground} />}
                <Text style={[styles.tabText, { color: foreground }]}>{mode === 'combined' ? '整体氛围' : '各自视角'}</Text>
              </View>
              {locked ? <Text style={[styles.note, { color: tokens.textSecondary }]}>双方同意后可看</Text> : null}
            </Pressable>
          );
        })}
      </GlassSurface>

      <GlassSurface borderRadius={22} fillGradient={dark ? warmGlass.reading : undefined} contentStyle={styles.card}>
        <Text style={[styles.title, { color: tokens.textPrimary }]}>沟通中的变化</Text>
        <Text style={[styles.caption, { color: tokens.textSecondary }]}>AI 对授权对话的估计，仅供参考</Text>
        <View style={[styles.chartRow, { marginBottom: 7 + 15 * fontScale }]}>
          <View style={styles.labels}>
            {bands.map(b => (
              <Text key={b.name} style={[styles.bandName, { backgroundColor: b.bg, color: b.fg }]}>{b.name}</Text>
            ))}
          </View>
          <View onLayout={e => setWidth(e.nativeEvent.layout.width)} style={styles.plot}>
            <View style={[styles.bands, dark && { backgroundColor: color.divider }]} pointerEvents="none">
              {bands.map(b => (
                <LinearGradient key={b.name} colors={dark ? [b.bg, b.bg + 'EE'] : [b.bg + '97', b.bg + 'BA']} style={{ flex: 1 }} />
              ))}
              {width > 0 ? (
                <Svg width={width} height={HEIGHT} style={StyleSheet.absoluteFill} pointerEvents="none">
                  <CurvePath series={dual ? mine : all} x={x} stroke={curve} />
                  {dual ? <CurvePath series={partner} x={x} stroke={dark ? color.sadText : BLUE} dashed /> : null}
                </Svg>
              ) : null}
            </View>
            {width > 0 && !dual ? pins.map(point => {
              const top = getBandYRatio(point.band) * HEIGHT;
              const left = x(point.offsetSec);
              return (
                <View key={point.id} style={[styles.marker, { top: top - 20, left: left - 20 }]} pointerEvents="box-none">
                  <View style={[styles.guide, dark && { borderColor: color.honeyTop + 'BA' }]} pointerEvents="none" />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={elapsed(point.offsetSec) + ' ' + (point.pinLabel ?? '关键转折')}
                    accessibilityState={{ expanded: selectedPointId === point.id }}
                    aria-expanded={selectedPointId === point.id}
                    onPress={() => onSelectPoint(point.id)}
                    style={styles.pinTarget}
                  >
                    <View style={[styles.pin, dark && { backgroundColor: marker, borderColor: color.textPrimary }, selectedPointId === point.id && styles.focused]} />
                  </Pressable>
                </View>
              );
            }) : null}
            {width > 0 && ticks.map(t => (
              <Text
                key={t}
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.tick, {
                  width: tickWidth, color: tokens.textSecondary,
                  left: Math.max(-16, Math.min(width - tickWidth + 10, x(t) - tickWidth / 2)),
                }]}
              >
                {elapsed(t)}
              </Text>
            ))}
          </View>
        </View>
        {dual ? (
          <Text style={[styles.caption, { color: tokens.textSecondary }]}>实线 · 我的视角　　 虚线 · TA 的视角</Text>
        ) : null}
        {pins.length > 0 ? (
          <View style={styles.timeline}>
            <Text style={[styles.sectionTitle, { color: tokens.textPrimary, borderLeftColor: marker }]}>关键转折</Text>
            {pins.map((point, index) => {
              const picked = selectedPointId === point.id;
              return (
                <Pressable
                  key={point.id}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: picked }}
                  aria-expanded={picked}
                  hitSlop={{ left: 8, right: 8 }}
                  onPress={() => onSelectPoint(point.id)}
                  style={[styles.turn, picked && { backgroundColor: tokens.tabBarActiveBg }]}
                >
                  {index !== pins.length - 1 ? <View style={[styles.connector, dark && { borderColor: color.divider + '73' }]} /> : null}
                  <View style={[styles.dot, { backgroundColor: marker }]} />
                  <Text style={[styles.pointText, { color: tokens.textSecondary }]}>{elapsed(point.offsetSec)}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pointText, { color: tokens.textPrimary }]}>
                      {point.pinLabel ?? (point.pinType && REVIEW_PIN_LABELS[point.pinType])}
                    </Text>
                    {picked && point.summaryText && point.summaryText !== point.pinLabel ? (
                      <Text style={[styles.caption, { color: tokens.textSecondary }]}>{point.summaryText}</Text>
                    ) : null}
                    {picked && point.aiActionText ? (
                      <Text style={[styles.caption, { color: tokens.textSecondary }]}>{point.aiActionText}</Text>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </GlassSurface>
    </>
  );
}

const styles = StyleSheet.create({
  segmented: { flexDirection: 'row', padding: 2 },
  selector: { minHeight: 38, flex: 1, alignItems: 'center', justifyContent: 'center' },
  fill: { ...StyleSheet.absoluteFill, borderRadius: 25, borderWidth: 1, borderColor: '#FFFBEC' },
  tabLine: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  tabText: { fontSize: 13, fontWeight: '600', lineHeight: 18, flexShrink: 1, textAlign: 'center' },
  note: { fontSize: 10, lineHeight: 14 },
  card: { paddingHorizontal: 17, paddingVertical: 12 },
  title: { fontSize: 17, lineHeight: 23, fontWeight: '700' },
  caption: { fontSize: 11.5, lineHeight: 17, fontWeight: '500' },
  chartRow: { flexDirection: 'row', gap: 6, marginHorizontal: -5, marginTop: 14 },
  labels: { justifyContent: 'space-around' },
  bandName: { fontSize: 10.5, fontWeight: '600', lineHeight: 18, paddingHorizontal: 7, borderRadius: 10, overflow: 'hidden' },
  plot: { flex: 1, height: HEIGHT },
  bands: { ...StyleSheet.absoluteFill, overflow: 'hidden', borderRadius: 8, gap: 0.5, backgroundColor: '#FFF' },
  marker: { position: 'absolute', bottom: 0, width: 40 },
  guide: { position: 'absolute', top: 20, left: 20, bottom: 0, borderLeftWidth: 1, borderStyle: 'dashed', borderColor: '#CEA778' },
  pinTarget: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  pin: { width: 9, height: 9, borderRadius: 5, backgroundColor: GOLD, borderWidth: 1.5, borderColor: '#FFF' },
  focused: { transform: [{ scale: 1.5 }] },
  tick: { position: 'absolute', top: HEIGHT + 3, textAlign: 'center', fontSize: 10.5, fontWeight: '500' },
  timeline: { marginTop: 8 },
  sectionTitle: { fontSize: 14, fontWeight: '700', lineHeight: 17, borderLeftWidth: 3, paddingLeft: 7, marginBottom: 6 },
  turn: { flexDirection: 'row', gap: 10, paddingLeft: 10, paddingVertical: 3, minHeight: 23, borderRadius: 10 },
  connector: { position: 'absolute', top: 11, left: 13, bottom: -11, borderLeftWidth: 1, borderColor: GOLD, borderStyle: 'dashed' },
  dot: { marginTop: 5, width: 7, height: 7, borderRadius: 4 },
  pointText: { fontSize: 11.5, lineHeight: 17, fontWeight: '500' },
});
