import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { fonts, radius, spacing, ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export type PermissionScope = 'microphone' | 'library';

const copy = {
  microphone: {
    title: '需要麦克风权限',
    body: '录音只在你按住语音按钮时进行。录制完成后会立即发送，或在右上滑时转成文字草稿。',
    icon: 'mic-outline' as const,
  },
  library: {
    title: '需要相册权限',
    body: '相册权限只用于选择要发送给伴侣的照片和视频。未选中的内容不会被读取或上传。',
    icon: 'images-outline' as const,
  },
};

export function PermissionDialog({
  scope,
  onClose,
}: {
  scope: PermissionScope | null;
  onClose: () => void;
}) {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const content = scope ? copy[scope] : null;
  return (
    <Modal visible={scope !== null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable accessibilityLabel="关闭权限说明" onPress={onClose} style={styles.backdrop} />
        {content ? (
          <View accessibilityRole="alert" style={styles.card}>
            <View style={styles.icon}>
              <Ionicons name={content.icon} size={28} color={themeColors.lavenderDark} />
            </View>
            <Text style={styles.title}>{content.title}</Text>
            <Text style={styles.body}>{content.body}</Text>
            <View style={styles.actions}>
              <Pressable
                accessibilityLabel="暂不授权"
                accessibilityRole="button"
                onPress={onClose}
                style={styles.secondary}
              >
                <Text style={styles.secondaryText}>暂不</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="去系统设置"
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  void Linking.openSettings();
                }}
                style={styles.primary}
              >
                <Text style={styles.primaryText}>去系统设置</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
  root: {
    flex: 1,
    padding: spacing.x5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(24,21,39,0.38)',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    padding: spacing.x5,
    borderRadius: radius.large,
    backgroundColor: themeColors.glassSurfaceStrong,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    gap: spacing.x3,
  },
  icon: {
    width: 54,
    height: 54,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.lavenderPale,
  },
  title: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  body: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.x2,
    marginTop: spacing.x2,
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: spacing.x4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.lavenderPale,
  },
  secondaryText: {
    color: themeColors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  primary: {
    minHeight: 44,
    paddingHorizontal: spacing.x4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.amber,
  },
  primaryText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  });
}
