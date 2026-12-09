import { Ionicons } from '@expo/vector-icons';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeContext';

const MAX_SWIPE_TRANSLATE = -56;
const SWIPE_CAPTURE_DX = -10;
const SWIPE_TRIGGER_DX = -48;

export function shouldCaptureSwipeQuote(dx: number, dy: number): boolean {
  return dx < SWIPE_CAPTURE_DX && Math.abs(dx) > Math.abs(dy) * 1.6;
}

export function shouldTriggerSwipeQuote(dx: number): boolean {
  return dx <= SWIPE_TRIGGER_DX;
}

export function SwipeableMessageRow({
  disabled = false,
  onQuote,
  children,
}: {
  disabled?: boolean;
  onQuote: () => void;
  children: ReactNode;
}) {
  const { colors: themeColors } = useTheme();
  const [translateX] = useState(() => new Animated.Value(0));
  const disabledRef = useRef(disabled);
  const onQuoteRef = useRef(onQuote);
  const lastDxRef = useRef(0);

  useEffect(() => {
    disabledRef.current = disabled;
    onQuoteRef.current = onQuote;
  }, [disabled, onQuote]);

  const springBack = () => {
    if (process.env.JEST_WORKER_ID) {
      translateX.setValue(0);
      return;
    }
    Animated.spring(translateX, {
      toValue: 0,
      friction: 7,
      tension: 120,
      useNativeDriver: true,
    }).start();
  };

  const panResponder = useMemo(
    () =>
      // PanResponder only reads these refs inside post-mount gesture callbacks.
      // eslint-disable-next-line react-hooks/refs
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          !disabledRef.current && shouldCaptureSwipeQuote(gesture.dx, gesture.dy),
        onPanResponderGrant: () => {
          lastDxRef.current = 0;
        },
        onPanResponderMove: (_, gesture) => {
          lastDxRef.current = gesture.dx;
          const damped = Math.max(
            MAX_SWIPE_TRANSLATE,
            Math.min(0, gesture.dx * 0.48),
          );
          translateX.setValue(damped);
        },
        onPanResponderRelease: (_, gesture) => {
          const finalDx = gesture.dx || lastDxRef.current;
          lastDxRef.current = 0;
          springBack();
          if (!disabledRef.current && shouldTriggerSwipeQuote(finalDx)) {
            onQuoteRef.current();
          }
        },
        onPanResponderTerminate: () => {
          lastDxRef.current = 0;
          springBack();
        },
        onPanResponderTerminationRequest: () => true,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  return (
    <View style={styles.container} {...panResponder.panHandlers}>
      <Animated.View
        pointerEvents="none"
        accessibilityLabel="左滑引用提示"
        style={[
          styles.quoteBadgeWrap,
          {
            opacity: translateX.interpolate({
              inputRange: [-48, -14, 0],
              outputRange: [1, 0.72, 0],
              extrapolate: 'clamp',
            }),
            transform: [
              {
                scale: translateX.interpolate({
                  inputRange: [-48, -14, 0],
                  outputRange: [1, 0.75, 0.5],
                  extrapolate: 'clamp',
                }),
              },
            ],
          },
        ]}
      >
        <View style={styles.quoteBadge}>
          <Ionicons
            name="return-up-back"
            size={15}
            color={themeColors.amberAccentText}
          />
        </View>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'center',
  },
  quoteBadgeWrap: {
    position: 'absolute',
    right: 8,
    alignSelf: 'center',
  },
  quoteBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(221, 161, 94, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
