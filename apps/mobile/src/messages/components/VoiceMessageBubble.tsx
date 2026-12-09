import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { fonts, spacing, ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

export function VoiceMessageBubble({
  durationMs,
  mine,
  progress,
  playing,
  onPress,
  onLongPress,
  delayLongPress = 260,
}: {
  durationMs: number;
  mine: boolean;
  progress: number;
  playing: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  delayLongPress?: number;
}) {
  const { width } = useWindowDimensions();
  const { colors: themeColors, theme, isDark } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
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
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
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
        color={themeColors.amberAccentText}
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
                      ? themeColors.amberAccentText
                      : isDark
                        ? 'rgba(232,179,115,0.34)'
                        : 'rgba(181,114,46,0.28)'
                    : active
                      ? themeColors.amberAccentText
                      : isDark
                        ? 'rgba(242,235,225,0.24)'
                        : 'rgba(138,115,96,0.26)',
                },
              ]}
            />
          );
        })}
        <View
          testID="voice-progress"
          style={[
            styles.progress,
            { width: `${normalizedProgress * 100}%` },
            mine ? styles.progressMine : styles.progressPartner,
          ]}
        />
      </View>
      <Text style={[styles.duration, mine && styles.mineText]}>
        {durationSeconds}″
      </Text>
    </Pressable>
  );
}

function createStyles(themeColors: ThemeColors, theme: TimeMateTheme) {
  return StyleSheet.create({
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
      // P5：语音气泡与文字气泡同规（我方 bubbleSelf + 细金边）。
      borderBottomRightRadius: 7,
      backgroundColor: theme.surface.bubbleSelf,
      borderWidth: 1,
      borderColor: theme.border.bubbleSelf,
    },
    partner: {
      // P5：语音气泡与文字气泡同规（对方 bubbleOther + 细边）。
      borderBottomLeftRadius: 7,
      backgroundColor: theme.surface.bubbleOther,
      borderWidth: 1,
      borderColor: theme.border.subtle,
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
    },
    progressMine: {
      backgroundColor: themeColors.amberAccentText,
    },
    progressPartner: {
      backgroundColor: themeColors.amberAccentText,
    },
    duration: {
      color: themeColors.ink,
      fontFamily: fonts.body,
      fontSize: 14,
      fontWeight: '700',
    },
    mineText: {
      color: themeColors.ink,
    },
    pressed: {
      opacity: 0.72,
    },
  });
}
