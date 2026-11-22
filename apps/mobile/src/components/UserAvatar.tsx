import { Ionicons } from '@expo/vector-icons';
import { Image, StyleSheet, View } from 'react-native';

import type { AvatarKey } from '@/auth/types';
import { colors } from '@/theme';

const avatarStyles: Record<
  AvatarKey,
  { backgroundColor: string; color: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  lavender: { backgroundColor: '#2E2823', color: '#E9B97F', icon: 'happy-outline' },
  peach: { backgroundColor: '#362622', color: '#E5A188', icon: 'flower-outline' },
  mint: { backgroundColor: '#212E29', color: '#86BEA9', icon: 'leaf-outline' },
  sky: { backgroundColor: '#222A34', color: '#9BB3CF', icon: 'cloud-outline' },
  sun: { backgroundColor: '#362D1F', color: '#E9B97F', icon: 'sunny-outline' },
  rose: { backgroundColor: '#352429', color: '#DFA0AA', icon: 'heart-outline' },
};

export function UserAvatar({
  avatarKey,
  avatarUrl,
  size = 48,
}: {
  avatarKey: AvatarKey | null | undefined;
  avatarUrl?: string | null;
  size?: number;
}) {
  const avatar = avatarStyles[avatarKey ?? 'lavender'];
  if (avatarUrl) {
    return (
      <View
        style={[
          styles.avatar,
          styles.photoBorder,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: avatar.backgroundColor,
          },
        ]}
      >
        <Image
          accessibilityLabel="自定义头像"
          source={{ uri: avatarUrl }}
          style={{
            width: size - 2,
            height: size - 2,
            borderRadius: (size - 2) / 2,
          }}
          resizeMode="cover"
        />
      </View>
    );
  }
  return (
    <View
      style={[
        styles.avatar,
        styles.presetBorder,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: avatar.backgroundColor,
        },
      ]}
    >
      <Ionicons name={avatar.icon} size={Math.round(size * 0.46)} color={avatar.color} />
    </View>
  );
}

export function MaMaiAvatar({ size = 48 }: { size?: number }) {
  return (
    <View
      accessibilityLabel="麦麦黄色玩偶头像"
      style={[
        styles.mamai,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
      ]}
    >
      <View
        style={[
          styles.mamaiHead,
          {
            width: size * 0.72,
            height: size * 0.68,
            borderRadius: size * 0.32,
          },
        ]}
      >
        <View
          style={[
            styles.mamaiEye,
            { width: size * 0.075, height: size * 0.09 },
          ]}
        />
        <View
          style={[
            styles.mamaiEye,
            { width: size * 0.075, height: size * 0.09 },
          ]}
        />
      </View>
      <View
        style={[
          styles.mamaiEar,
          {
            width: size * 0.24,
            height: size * 0.24,
            borderRadius: size * 0.12,
            right: size * 0.12,
            top: size * 0.08,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  presetBorder: {
    borderWidth: 1,
    borderColor: colors.warmBorder,
  },
  photoBorder: {
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.45)',
  },
  mamai: {
    backgroundColor: '#2B2319',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  mamaiHead: {
    backgroundColor: '#E8C15A',
    borderWidth: 2,
    borderColor: 'rgba(244, 236, 224, 0.9)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    zIndex: 2,
  },
  mamaiEye: {
    borderRadius: 999,
    backgroundColor: '#2B231D',
  },
  mamaiEar: {
    position: 'absolute',
    backgroundColor: '#E8C15A',
    borderWidth: 1.5,
    borderColor: 'rgba(244, 236, 224, 0.85)',
  },
});
