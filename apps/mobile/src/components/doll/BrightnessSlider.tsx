/**
 * 灯效亮度无级 Slider（第二轮打磨 §六，10%–100%，默认 68%）。
 *
 * - 轨道 8dp、圆角 4dp：未填充为深棕凹槽（深色 rgba(255,255,255,0.08) /
 *   浅色 rgba(180,140,100,0.18)），已填充为琥珀/蜂蜜金渐变；
 * - 滑块 22dp 发光圆钮（带同色微光环）；
 * - 拖动实时 onChange（调用方只更新本地 state 联动灯阵），同步硬件用
 *   onCommit：拖动中每 400ms 最多同步一次，松手时必同步一次，
 *   避免每帧都发 setBrightness。
 *
 * 注意：PanResponder 在 useEffect 里创建（不在 render 中），避免在渲染
 * 期间访问 ref / 调用非纯函数。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  PanResponder,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type PanResponderInstance,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import {
  BRIGHTNESS_MAX,
  BRIGHTNESS_MIN,
  clampBrightnessPercent,
  sliderValueFromX,
} from './heartMatrix';
import { useTheme } from '@/theme/ThemeContext';

const TRACK_HEIGHT = 8;
const THUMB_SIZE = 22;
const THUMB_GLOW_SIZE = 32;
const TOUCH_HEIGHT = 30;
/** 拖动中同步硬件的最短间隔，避免每帧发 setBrightness。 */
const COMMIT_THROTTLE_MS = 400;
/** 无障碍增减步长。 */
const ACCESSIBILITY_STEP = 5;

export interface BrightnessSliderProps {
  /** 当前亮度 10–100（调用方本地 state）。 */
  value: number;
  /** 拖动实时回调：只更新本地 state，不发硬件调用。 */
  onChange: (value: number) => void;
  /** 提交回调：松手时必调一次，拖动中节流调用（调 setBrightness）。 */
  onCommit: (value: number) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}

export function BrightnessSlider({
  value,
  onChange,
  onCommit,
  disabled = false,
  accessibilityLabel = '灯效亮度',
}: BrightnessSliderProps) {
  const { isDark, theme } = useTheme();
  const [trackWidth, setTrackWidth] = useState(0);
  const [panHandlers, setPanHandlers] = useState<
    PanResponderInstance['panHandlers'] | undefined
  >(undefined);
  const trackWidthRef = useRef(0);
  const valueRef = useRef(clampBrightnessPercent(value));
  const lastCommitAtRef = useRef(0);
  const callbacksRef = useRef({ onChange, onCommit });

  const clampedValue = clampBrightnessPercent(value);
  const fraction = (clampedValue - BRIGHTNESS_MIN) / (BRIGHTNESS_MAX - BRIGHTNESS_MIN);

  useEffect(() => {
    callbacksRef.current = { onChange, onCommit };
  });

  useEffect(() => {
    valueRef.current = clampedValue;
  }, [clampedValue]);

  const commit = useCallback((next: number, force: boolean) => {
    const now = Date.now();
    if (!force && now - lastCommitAtRef.current < COMMIT_THROTTLE_MS) return;
    lastCommitAtRef.current = now;
    callbacksRef.current.onCommit(next);
  }, []);

  const handleMove = useCallback(
    (x: number) => {
      const next = sliderValueFromX(x, trackWidthRef.current);
      if (next === valueRef.current) return;
      valueRef.current = next;
      callbacksRef.current.onChange(next);
      commit(next, false);
    },
    [commit],
  );

  useEffect(() => {
    const responder = PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled,
      onMoveShouldSetPanResponder: () => !disabled,
      onPanResponderGrant: (event) => {
        handleMove(event.nativeEvent.locationX);
      },
      onPanResponderMove: (event) => {
        handleMove(event.nativeEvent.locationX);
      },
      onPanResponderRelease: () => {
        commit(valueRef.current, true);
      },
      onPanResponderTerminate: () => {
        commit(valueRef.current, true);
      },
    });
    setPanHandlers(responder.panHandlers);
  }, [disabled, commit, handleMove]);

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    trackWidthRef.current = width;
    setTrackWidth(width);
  };

  const adjust = (delta: number) => {
    const next = clampBrightnessPercent(clampedValue + delta);
    valueRef.current = next;
    callbacksRef.current.onChange(next);
    commit(next, true);
  };

  const thumbLeft =
    trackWidth > 0 ? fraction * (trackWidth - THUMB_SIZE) : 0;

  return (
    <View
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: BRIGHTNESS_MIN, max: BRIGHTNESS_MAX, now: clampedValue }}
      accessibilityActions={[
        { name: 'increment', label: '调亮' },
        { name: 'decrement', label: '调暗' },
      ]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'increment') adjust(ACCESSIBILITY_STEP);
        if (event.nativeEvent.actionName === 'decrement') adjust(-ACCESSIBILITY_STEP);
      }}
      onLayout={handleLayout}
      {...panHandlers}
      style={[styles.touchArea, disabled && styles.disabled]}
    >
      <View
        style={[
          styles.track,
          {
            backgroundColor: isDark
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(180, 140, 100, 0.18)',
          },
        ]}
      >
        <LinearGradient
          colors={theme.accent.cta}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.fill, { width: fraction * trackWidth }]}
        />
      </View>
      <View
        pointerEvents="none"
        style={[styles.thumbWrap, { left: thumbLeft }]}
      >
        <Image
          source={require('../../../assets/home/amber-glow-soft.png')}
          style={[styles.thumbGlow, { tintColor: theme.accent.iconGlow }]}
          resizeMode="contain"
        />
        <View
          style={[
            styles.thumb,
            {
              backgroundColor: '#FFF6E8',
              borderColor: theme.accent.cta[1] ?? '#F1B46F',
              shadowColor: theme.accent.cta[1] ?? '#F1B46F',
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  touchArea: {
    height: TOUCH_HEIGHT,
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  track: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    overflow: 'hidden',
  },
  fill: {
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
  },
  thumbWrap: {
    position: 'absolute',
    top: (TOUCH_HEIGHT - THUMB_GLOW_SIZE) / 2,
    width: THUMB_GLOW_SIZE,
    height: THUMB_GLOW_SIZE,
    marginLeft: (THUMB_SIZE - THUMB_GLOW_SIZE) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 羽化光晕资产（同类审计：旧实心圆 opacity 0.28 是硬边光盘）。
  thumbGlow: {
    position: 'absolute',
    width: THUMB_GLOW_SIZE,
    height: THUMB_GLOW_SIZE,
    opacity: 0.55,
  },
  thumb: {
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    borderWidth: 1,
    shadowOpacity: 0.55,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
});
