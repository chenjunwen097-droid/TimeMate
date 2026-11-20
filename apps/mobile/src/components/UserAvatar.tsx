import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import type { AvatarKey } from '@/auth/types';

const avatarStyles: Record<
  AvatarKey,
  { backgroundColor: string; color: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  lavender: { backgroundColor: '#E7E3FF', color: '#675FC4', icon: 'happy-outline' },
  peach: { backgroundColor: '#FFE3DD', color: '#C66B61', icon: 'flower-outline' },
  mint: { backgroundColor: '#DDF3EA', color: '#3D8D78', icon: 'leaf-outline' },
  sky: { backgroundColor: '#DFE9FF', color: '#5F79B8', icon: 'cloud-outline' },
  sun: { backgroundColor: '#FFF1D1', color: '#B77E2E', icon: 'sunny-outline' },
  rose: { backgroundColor: '#FFE1E9', color: '#C15E7B', icon: 'heart-outline' },
};

export function UserAvatar({
  avatarKey,
  size = 48,
}: {
  avatarKey: AvatarKey | null | undefined;
  size?: number;
}) {
  const avatar = avatarStyles[avatarKey ?? 'lavender'];
  return (
    <View
      accessibilityLabel="麦麦黄色玩偶头像"
      style={[
        styles.avatar,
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
  },
  mamai: {
    backgroundColor: '#FFF8E7',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  mamaiHead: {
    backgroundColor: '#F6D45C',
    borderWidth: 2.5,
    borderColor: 'rgba(255,255,255,0.96)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    zIndex: 2,
  },
  mamaiEye: {
    borderRadius: 999,
    backgroundColor: '#3A415A',
  },
  mamaiEar: {
    position: 'absolute',
    backgroundColor: '#F6D45C',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.94)',
  },
});
