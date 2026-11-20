import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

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
  const durationSeconds = Math.max(1, Math.round(durationMs / 1000));
  const normalizedProgress = Math.max(0, Math.min(1, progress));
  const bubbleWidth = Math.min(200, Math.max(96, 84 + durationSeconds * 7));
  const bars = [8, 13, 17, 11, 18, 14, 10, 16, 12, 15];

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
        size={17}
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
    minWidth: 96,
    maxWidth: 200,
    minHeight: 38,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  mine: {
    backgroundColor: colors.lavender,
  },
  partner: {
    backgroundColor: colors.white,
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
    fontSize: 12,
    fontWeight: '700',
  },
  mineText: {
    color: colors.white,
  },
  pressed: {
    opacity: 0.72,
  },
});
