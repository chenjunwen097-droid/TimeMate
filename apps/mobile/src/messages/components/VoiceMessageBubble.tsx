import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { colors, fonts, spacing } from '@/theme';

export function VoiceMessageBubble({
  durationMs,
  mine,
  progress,
  playing,
  onPress,
}: {
  durationMs: number;
  mine: boolean;
  progress: number;
  playing: boolean;
  onPress: () => void;
}) {
  const { width } = useWindowDimensions();
  const durationSeconds = Math.max(1, Math.round(durationMs / 1000));
  const normalizedProgress = Math.max(0, Math.min(1, progress));
  const viewportWidth = Math.min(width || 390, 430);
  const baseWidth = Math.round(viewportWidth * 0.4);
  const maxWidth = Math.round(viewportWidth * 0.56);
  const bubbleWidth = Math.min(
    maxWidth,
    baseWidth + Math.min(Math.max(0, durationSeconds - 1), 20) * 2,
  );
  const bars = [9, 14, 19, 12, 20, 15, 11, 18, 13, 16];

  return (
    <Pressable
      accessibilityLabel={playing ? '暂停语音' : `播放语音 ${durationSeconds} 秒`}
      accessibilityRole="button"
      accessibilityState={{ selected: playing }}
      onPress={onPress}
      style={({ pressed }) => [
        { width: bubbleWidth },
        styles.root,
        mine ? styles.mine : styles.partner,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={playing ? 'pause' : 'play'}
        size={19}
        color={mine ? colors.white : colors.lavenderDark}
      />
      <View style={styles.waveform}>
        {bars.map((height, index) => {
          const active = index / bars.length <= normalizedProgress;
          return (
            <View
              key={`${height}-${index}`}
              style={[
                styles.bar,
                {
                  height,
                  backgroundColor: mine
                    ? active
                      ? colors.white
                      : 'rgba(255,255,255,0.42)'
                    : active
                      ? colors.lavenderDark
                      : 'rgba(80,86,188,0.24)',
                },
              ]}
            />
          );
        })}
        <View
          testID="voice-progress"
          style={[styles.progress, { width: `${normalizedProgress * 100}%` }]}
        />
      </View>
      <Text style={[styles.duration, mine && styles.mineText]}>
        {durationSeconds}″
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    height: 46,
    minHeight: 46,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x4,
    paddingVertical: 0,
  },
  mine: {
    borderBottomRightRadius: 7,
    backgroundColor: colors.lavender,
  },
  partner: {
    borderBottomLeftRadius: 7,
    backgroundColor: 'rgba(255,255,255,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(111,116,216,0.14)',
  },
  waveform: {
    position: 'relative',
    flex: 1,
    minHeight: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  bar: {
    width: 3,
    borderRadius: 2,
  },
  progress: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(111,116,216,0.48)',
  },
  duration: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  mineText: {
    color: colors.white,
  },
  pressed: {
    opacity: 0.72,
  },
});
