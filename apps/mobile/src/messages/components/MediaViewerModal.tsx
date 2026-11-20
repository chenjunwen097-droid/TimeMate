import { Ionicons } from '@expo/vector-icons';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts, spacing } from '@/theme';

function formatVideoClock(seconds: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function MediaViewerModal({
  visible,
  kind,
  url,
  onClose,
}: {
  visible: boolean;
  kind: 'image' | 'video' | null;
  url: string | null;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  if (!visible || !kind || !url) return null;
  return (
    <Modal
      visible
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {kind === 'image' ? (
          <Image
            accessibilityLabel="图片预览"
            resizeMode="contain"
            source={{ uri: url }}
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View accessibilityLabel="视频播放器" style={StyleSheet.absoluteFill}>
            <VideoPlayer url={url} bottomInset={insets.bottom} />
          </View>
        )}
        <Pressable
          accessibilityLabel="关闭媒体预览"
          accessibilityRole="button"
          onPress={onClose}
          style={[styles.close, { top: insets.top + spacing.x2 }]}
        >
          <Ionicons name="close" size={27} color={colors.white} />
        </Pressable>
      </View>
    </Modal>
  );
}

function VideoPlayer({ url, bottomInset }: { url: string; bottomInset: number }) {
  const player = useVideoPlayer(url, (instance) => {
    instance.loop = false;
    instance.timeUpdateEventInterval = 0.25;
    instance.play();
  });
  const [isPlaying, setIsPlaying] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);

  useEffect(() => {
    if (!player || typeof player.addListener !== 'function') return;
    const playingSub = player.addListener('playingChange', (payload) => {
      setIsPlaying(payload.isPlaying);
    });
    const timeSub = player.addListener('timeUpdate', (payload) => {
      setCurrentTime(payload.currentTime);
      if (player.duration > 0) setDuration(player.duration);
    });
    const statusSub = player.addListener('statusChange', () => {
      if (player.duration > 0) setDuration(player.duration);
    });
    const loadSub = player.addListener('sourceLoad', () => {
      if (player.duration > 0) setDuration(player.duration);
    });
    const endSub = player.addListener('playToEnd', () => {
      setIsPlaying(false);
      if (player.duration > 0) setCurrentTime(player.duration);
    });
    return () => {
      playingSub?.remove?.();
      timeSub?.remove?.();
      statusSub?.remove?.();
      loadSub?.remove?.();
      endSub?.remove?.();
    };
  }, [player]);

  const togglePlay = () => {
    if (!player) return;
    if (isPlaying) {
      player.pause?.();
      setIsPlaying(false);
    } else {
      if (duration > 0 && currentTime >= duration - 0.15) {
        player.replay?.();
        setCurrentTime(0);
      } else {
        player.play?.();
      }
      setIsPlaying(true);
    }
  };

  const seekToOffset = (locationX: number) => {
    if (!player || trackWidth <= 0 || duration <= 0) return;
    const ratio = Math.max(0, Math.min(1, locationX / trackWidth));
    const target = ratio * duration;
    player.seekBy?.(target - currentTime);
    setCurrentTime(target);
  };

  const progress = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView
        contentFit="contain"
        nativeControls={false}
        player={player}
        style={StyleSheet.absoluteFill}
      />
      <View
        accessibilityLabel="视频播放控制栏"
        style={[styles.controlsBar, { bottom: Math.max(bottomInset, spacing.x4) + spacing.x3 }]}
      >
        <Pressable
          accessibilityLabel={isPlaying ? '暂停视频' : '播放视频'}
          accessibilityRole="button"
          hitSlop={8}
          onPress={togglePlay}
          style={styles.playToggle}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={20}
            color={colors.white}
          />
        </Pressable>
        <Pressable
          accessibilityLabel="视频进度条"
          onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
          onPress={(event) => seekToOffset(event.nativeEvent.locationX)}
          style={styles.progressHitArea}
        >
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
          </View>
        </Pressable>
        <Text style={styles.timeText}>
          {formatVideoClock(currentTime)} / {formatVideoClock(duration)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#08070C',
  },
  close: {
    position: 'absolute',
    left: spacing.x4,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,13,25,0.58)',
  },
  controlsBar: {
    position: 'absolute',
    left: spacing.x4,
    right: spacing.x4,
    minHeight: 52,
    borderRadius: 26,
    paddingHorizontal: spacing.x3,
    backgroundColor: 'rgba(15,13,25,0.74)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  playToggle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressHitArea: {
    flex: 1,
    height: 28,
    justifyContent: 'center',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.28)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.white,
  },
  timeText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
});
