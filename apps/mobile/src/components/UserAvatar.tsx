import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import type { AvatarKey } from '@/auth/types';
import { colors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import { preserveStableSignedUrl } from '@/utils/stableSignedUrl';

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
  const [trackedAvatarUrl, setTrackedAvatarUrl] = useState(avatarUrl);
  const [stableAvatarUrl, setStableAvatarUrl] = useState<string | null>(
    () => avatarUrl ?? null,
  );

  if (avatarUrl !== trackedAvatarUrl) {
    setTrackedAvatarUrl(avatarUrl);
    const nextStable = preserveStableSignedUrl(stableAvatarUrl, avatarUrl);
    if (nextStable !== stableAvatarUrl) {
      setStableAvatarUrl(nextStable);
    }
  }

  if (stableAvatarUrl) {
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
          source={{ uri: stableAvatarUrl }}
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

export function MaMaiAvatar({
  size = 48,
  frameless = false,
}: {
  size?: number;
  frameless?: boolean;
}) {
  const { isDark } = useTheme();
  const imageSize = frameless ? size : Math.round(size * 0.92);

  if (frameless) {
    return (
      <View
        accessibilityLabel="麦麦黄色玩偶头像"
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Image
          source={require('../../assets/images/mamai-avatar.png')}
          style={{
            width: imageSize,
            height: imageSize,
          }}
          resizeMode="contain"
        />
      </View>
    );
  }

  return (
    <View
      accessibilityLabel="麦麦黄色玩偶头像"
      style={[
        styles.mamai,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: isDark ? 'rgba(46, 36, 26, 0.78)' : '#FFF8EE',
          borderColor: isDark
            ? 'rgba(233, 185, 127, 0.44)'
            : 'rgba(217, 154, 78, 0.36)',
        },
      ]}
    >
      <Image
        source={require('../../assets/images/mamai-avatar.png')}
        style={{
          width: imageSize,
          height: imageSize,
        }}
        resizeMode="contain"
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
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
