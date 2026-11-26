import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { ResolvedRoomScene } from '@/api/room';
import { ROOM_SCENE_META } from './roomConfig';

interface RoomAtmosphereEffectsProps {
  scene: ResolvedRoomScene;
  canvasWidth: number;
  canvasHeight: number;
  active: boolean;
  partnerInRoom: boolean;
  lampPulseKey: number;
}

const RAIN_DROPS = [
  { left: 0.07, duration: 3100, delay: 0, length: 34, opacity: 0.52 },
  { left: 0.14, duration: 2600, delay: 450, length: 24, opacity: 0.44 },
  { left: 0.22, duration: 3500, delay: 900, length: 40, opacity: 0.58 },
  { left: 0.31, duration: 2900, delay: 200, length: 28, opacity: 0.48 },
  { left: 0.39, duration: 3300, delay: 1100, length: 36, opacity: 0.50 },
  { left: 0.47, duration: 2500, delay: 600, length: 22, opacity: 0.42 },
  { left: 0.56, duration: 3600, delay: 1400, length: 42, opacity: 0.56 },
  { left: 0.64, duration: 2800, delay: 320, length: 30, opacity: 0.46 },
  { left: 0.72, duration: 3400, delay: 820, length: 38, opacity: 0.54 },
  { left: 0.81, duration: 2700, delay: 120, length: 26, opacity: 0.44 },
  { left: 0.88, duration: 3200, delay: 980, length: 34, opacity: 0.50 },
  { left: 0.94, duration: 2950, delay: 540, length: 28, opacity: 0.46 },
];

const DUST_MOTES = [
  { x: 0.20, y: 0.36, size: 3.5, duration: 6400, delay: 0 },
  { x: 0.34, y: 0.48, size: 2.8, duration: 7200, delay: 800 },
  { x: 0.46, y: 0.32, size: 3.2, duration: 5800, delay: 1400 },
  { x: 0.58, y: 0.56, size: 3.8, duration: 6800, delay: 400 },
  { x: 0.66, y: 0.44, size: 2.6, duration: 5200, delay: 1000 },
  { x: 0.72, y: 0.62, size: 3.4, duration: 7600, delay: 1600 },
  { x: 0.28, y: 0.64, size: 2.5, duration: 6100, delay: 600 },
];

const BOKEH_LIGHTS = [
  { left: 0.08, top: 0.60, size: 16, duration: 4200, delay: 0 },
  { left: 0.32, top: 0.68, size: 20, duration: 5100, delay: 900 },
  { left: 0.64, top: 0.74, size: 18, duration: 4600, delay: 500 },
  { left: 0.84, top: 0.64, size: 22, duration: 5500, delay: 1300 },
];

function SlidingRainStreak({
  leftRatio,
  duration,
  delay,
  length,
  maxOpacity,
  containerHeight,
  active,
}: {
  leftRatio: number;
  duration: number;
  delay: number;
  length: number;
  maxOpacity: number;
  containerHeight: number;
  active: boolean;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(progress);
      return;
    }
    progress.value = 0;
    progress.value = withDelay(
      delay,
      withRepeat(
        withTiming(1, { duration, easing: Easing.inOut(Easing.quad) }),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(progress);
  }, [active, delay, duration, progress]);

  const animStyle = useAnimatedStyle(() => {
    const translateY = interpolate(
      progress.value,
      [0, 1],
      [-length, containerHeight + length],
    );
    const opacity = interpolate(
      progress.value,
      [0, 0.12, 0.82, 1],
      [0, maxOpacity, maxOpacity * 0.85, 0],
    );
    return {
      opacity,
      transform: [{ translateY }],
    };
  });

  return (
    <Animated.View
      style={[
        styles.rainStreakWrap,
        { left: `${leftRatio * 100}%`, height: length },
        animStyle,
      ]}
    >
      <LinearGradient
        colors={['rgba(210,232,255,0)', 'rgba(210,232,255,0.45)', 'rgba(240,248,255,0.88)']}
        style={styles.rainStreakLine}
      />
      <View style={styles.rainHead} />
    </Animated.View>
  );
}

function FloatingDustMote({
  x,
  y,
  size,
  duration,
  delay,
  color,
  canvasWidth,
  canvasHeight,
  active,
}: {
  x: number;
  y: number;
  size: number;
  duration: number;
  delay: number;
  color: string;
  canvasWidth: number;
  canvasHeight: number;
  active: boolean;
}) {
  const drift = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(drift);
      return;
    }
    drift.value = 0;
    drift.value = withDelay(
      delay,
      withRepeat(
        withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(drift);
  }, [active, delay, drift, duration]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: interpolate(drift.value, [0, 0.5, 1], [0.15, 0.72, 0.2]),
    transform: [
      { translateY: interpolate(drift.value, [0, 1], [10, -18]) },
      { translateX: interpolate(drift.value, [0, 0.5, 1], [-5, 7, -3]) },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.dustMote,
        {
          left: x * canvasWidth,
          top: y * canvasHeight,
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
}

function BokehLight({
  left,
  top,
  size,
  duration,
  delay,
  active,
}: {
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  active: boolean;
}) {
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(pulse);
      return;
    }
    pulse.value = 0;
    pulse.value = withDelay(
      delay,
      withRepeat(
        withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(pulse);
  }, [active, delay, duration, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 1], [0.06, 0.34]),
    transform: [{ scale: interpolate(pulse.value, [0, 1], [0.9, 1.15]) }],
  }));

  return (
    <Animated.View
      style={[
        styles.bokehDot,
        {
          left: `${left * 100}%`,
          top: `${top * 100}%`,
          width: size,
          height: size,
          borderRadius: size / 2,
        },
        animStyle,
      ]}
    />
  );
}

export function RoomAtmosphereEffects({
  scene,
  canvasWidth,
  canvasHeight,
  active,
  partnerInRoom,
  lampPulseKey,
}: RoomAtmosphereEffectsProps) {
  const meta = ROOM_SCENE_META[scene];
  const ambientCycle = useSharedValue(0);
  const cloudDriftA = useSharedValue(0);
  const cloudDriftB = useSharedValue(0);
  const lampRipple = useSharedValue(0);
  const copresenceBreath = useSharedValue(0);

  useEffect(() => {
    if (!active) {
      cancelAnimation(ambientCycle);
      cancelAnimation(cloudDriftA);
      cancelAnimation(cloudDriftB);
      cancelAnimation(copresenceBreath);
      return;
    }
    ambientCycle.value = withRepeat(
      withTiming(1, { duration: 5400, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    if (meta.hasClouds) {
      cloudDriftA.value = 0;
      cloudDriftB.value = 0;
      cloudDriftA.value = withRepeat(
        withTiming(1, { duration: 22000, easing: Easing.linear }),
        -1,
        false,
      );
      cloudDriftB.value = withRepeat(
        withTiming(1, { duration: 30000, easing: Easing.linear }),
        -1,
        false,
      );
    } else {
      cancelAnimation(cloudDriftA);
      cancelAnimation(cloudDriftB);
    }
    if (partnerInRoom) {
      copresenceBreath.value = withRepeat(
        withTiming(1, { duration: 3200, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    } else {
      cancelAnimation(copresenceBreath);
      copresenceBreath.value = 0;
    }
    return () => {
      cancelAnimation(ambientCycle);
      cancelAnimation(cloudDriftA);
      cancelAnimation(cloudDriftB);
      cancelAnimation(copresenceBreath);
    };
  }, [active, ambientCycle, cloudDriftA, cloudDriftB, copresenceBreath, meta.hasClouds, partnerInRoom]);

  useEffect(() => {
    if (lampPulseKey <= 0) return;
    lampRipple.value = 0;
    lampRipple.value = withSequence(
      withTiming(1, { duration: 1200, easing: Easing.out(Easing.cubic) }),
      withTiming(0, { duration: 1 }),
    );
  }, [lampPulseKey, lampRipple]);

  const windowLeft = canvasWidth * 0.352;
  const windowTop = canvasHeight * 0.0;
  const windowWidth = canvasWidth * 0.308;
  const windowHeight = canvasHeight * 0.525;

  const lampCenterX = canvasWidth * 0.674;
  const lampCenterY = canvasHeight * 0.455;

  const wallShimmerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ambientCycle.value, [0, 1], [0.28, 0.88]),
    transform: [{ translateX: interpolate(ambientCycle.value, [0, 1], [-8, 10]) }],
  }));

  const deskGlowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ambientCycle.value, [0, 1], [0.35, 0.92]),
    transform: [{ scaleX: interpolate(ambientCycle.value, [0, 1], [0.96, 1.05]) }],
  }));

  const sunbeamStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ambientCycle.value, [0, 1], [0.35, 0.82]),
    transform: [
      { rotate: '-26deg' },
      { translateX: interpolate(ambientCycle.value, [0, 1], [-14, 14]) },
    ],
  }));

  const cloudAStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(cloudDriftA.value, [0, 1], [-windowWidth * 0.65, windowWidth * 1.1]),
      },
    ],
  }));

  const cloudBStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(cloudDriftB.value, [0, 1], [-windowWidth * 0.8, windowWidth * 1.15]),
      },
    ],
  }));

  const lampGlowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ambientCycle.value, [0, 1], [0.42, 0.84]),
    transform: [{ scale: interpolate(ambientCycle.value, [0, 1], [0.95, 1.08]) }],
  }));

  const copresenceHaloStyle = useAnimatedStyle(() => ({
    opacity: partnerInRoom ? interpolate(copresenceBreath.value, [0, 1], [0.3, 0.78]) : 0,
    transform: [{ scale: interpolate(copresenceBreath.value, [0, 1], [0.92, 1.18]) }],
  }));

  const lampRippleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(lampRipple.value, [0, 0.15, 1], [0, 0.85, 0]),
    transform: [{ scale: interpolate(lampRipple.value, [0, 1], [0.35, 2.35]) }],
  }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* Window-clipped atmospheric motion: drifting clouds, sliding rain, bokeh */}
      <View
        style={[
          styles.windowClip,
          {
            left: windowLeft,
            top: windowTop,
            width: windowWidth,
            height: windowHeight,
          },
        ]}
      >
        {meta.hasClouds ? (
          <>
            <Animated.View style={[styles.cloudLayerA, cloudAStyle]}>
              <LinearGradient
                colors={[
                  'rgba(255,255,255,0)',
                  'rgba(255,255,255,0.28)',
                  'rgba(255,255,255,0)',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
            <Animated.View style={[styles.cloudLayerB, cloudBStyle]}>
              <LinearGradient
                colors={[
                  'rgba(255,255,255,0)',
                  'rgba(255,255,255,0.22)',
                  'rgba(255,255,255,0)',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          </>
        ) : null}

        {meta.hasRain
          ? RAIN_DROPS.map((drop, index) => (
              <SlidingRainStreak
                key={`rain-${index}`}
                leftRatio={drop.left}
                duration={drop.duration}
                delay={drop.delay}
                length={drop.length}
                maxOpacity={drop.opacity}
                containerHeight={windowHeight}
                active={active}
              />
            ))
          : null}

        {meta.hasBokeh
          ? BOKEH_LIGHTS.map((light, index) => (
              <BokehLight
                key={`bokeh-${index}`}
                left={light.left}
                top={light.top}
                size={light.size}
                duration={light.duration}
                delay={light.delay}
                active={active}
              />
            ))
          : null}
      </View>

      {/* Diagonal morning / sunset / afternoon sunbeams sweeping across wall & desk */}
      {meta.sunbeamColor ? (
        <Animated.View
          style={[
            styles.sunbeamContainer,
            {
              left: canvasWidth * 0.12,
              top: canvasHeight * 0.04,
              width: canvasWidth * 0.42,
              height: canvasHeight * 0.72,
            },
            sunbeamStyle,
          ]}
        >
          <LinearGradient
            colors={[meta.sunbeamColor, 'rgba(255,235,200,0)']}
            start={{ x: 0.65, y: 0 }}
            end={{ x: 0.15, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}

      {/* Left wall light shimmer */}
      <Animated.View
        style={[
          styles.wallShimmer,
          {
            left: 0,
            top: canvasHeight * 0.10,
            width: canvasWidth * 0.28,
            height: canvasHeight * 0.54,
          },
          wallShimmerStyle,
        ]}
      >
        <LinearGradient
          colors={[meta.wallShimmerColor, 'rgba(0,0,0,0)']}
          start={{ x: 0.85, y: 0.2 }}
          end={{ x: 0, y: 0.85 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* Desk surface dynamic light reflection */}
      <Animated.View
        style={[
          styles.deskGlow,
          {
            left: canvasWidth * 0.24,
            top: canvasHeight * 0.64,
            width: canvasWidth * 0.56,
            height: canvasHeight * 0.24,
          },
          deskGlowStyle,
        ]}
      >
        <LinearGradient
          colors={[meta.deskGlowColor, 'rgba(0,0,0,0)']}
          start={{ x: 0.65, y: 0.1 }}
          end={{ x: 0.2, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      {/* Warm brass desk lamp breathing halo (off in sunny_afternoon unless resonance tapped) */}
      {meta.lampLit ? (
        <Animated.View
          style={[
            styles.lampHalo,
            {
              left: lampCenterX - 96,
              top: lampCenterY - 96,
            },
            lampGlowStyle,
          ]}
        />
      ) : null}

      {/* Partner co-presence dual warm halo */}
      {partnerInRoom ? (
        <Animated.View
          style={[
            styles.copresenceHalo,
            {
              left: lampCenterX - 118,
              top: lampCenterY - 118,
            },
            copresenceHaloStyle,
          ]}
        />
      ) : null}

      {/* Warm Lamp Resonance expanding ripple */}
      <Animated.View
        style={[
          styles.lampRipple,
          {
            left: lampCenterX - 72,
            top: lampCenterY - 72,
          },
          lampRippleStyle,
        ]}
      />

      {/* Floating sunlit / warm-lamp dust motes */}
      {DUST_MOTES.map((mote, index) => (
        <FloatingDustMote
          key={`dust-${index}`}
          x={mote.x}
          y={mote.y}
          size={mote.size}
          duration={mote.duration}
          delay={mote.delay}
          color={meta.dustColor}
          canvasWidth={canvasWidth}
          canvasHeight={canvasHeight}
          active={active}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  windowClip: {
    position: 'absolute',
    overflow: 'hidden',
  },
  cloudLayerA: {
    position: 'absolute',
    top: '12%',
    width: '72%',
    height: 46,
    borderRadius: 28,
  },
  cloudLayerB: {
    position: 'absolute',
    top: '44%',
    width: '62%',
    height: 36,
    borderRadius: 22,
  },
  rainStreakWrap: {
    position: 'absolute',
    width: 3,
    alignItems: 'center',
  },
  rainStreakLine: {
    width: 1.5,
    flex: 1,
    borderRadius: 1,
  },
  rainHead: {
    width: 3,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(235, 246, 255, 0.92)',
  },
  bokehDot: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 212, 138, 0.72)',
  },
  sunbeamContainer: {
    position: 'absolute',
    borderRadius: 48,
    overflow: 'hidden',
  },
  wallShimmer: {
    position: 'absolute',
    borderRadius: 64,
    overflow: 'hidden',
  },
  deskGlow: {
    position: 'absolute',
    borderRadius: 80,
    overflow: 'hidden',
  },
  lampHalo: {
    position: 'absolute',
    width: 192,
    height: 192,
    borderRadius: 96,
    backgroundColor: 'rgba(244, 179, 98, 0.22)',
  },
  copresenceHalo: {
    position: 'absolute',
    width: 236,
    height: 236,
    borderRadius: 118,
    borderWidth: 2,
    borderColor: 'rgba(255, 216, 152, 0.55)',
    backgroundColor: 'rgba(244, 179, 98, 0.14)',
  },
  lampRipple: {
    position: 'absolute',
    width: 144,
    height: 144,
    borderRadius: 72,
    borderWidth: 2.5,
    borderColor: 'rgba(255, 224, 166, 0.9)',
    backgroundColor: 'rgba(244, 179, 98, 0.16)',
  },
  dustMote: {
    position: 'absolute',
  },
});
