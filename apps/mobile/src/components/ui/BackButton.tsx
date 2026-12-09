import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeContext';

interface BackButtonProps {
  onPress: () => void;
  accessibilityLabel?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * 收敛后的全局返回按钮（P5，ui.md §3.1）。
 * 38×38、borderRadius 13 的 L1 静谧玻璃容器：均匀 surface.l1 填充 +
 * border.subtle 细边，零角落亮斑。浅色另加 theme.shadow.card 轻暖影。
 * 与 spec 字面值的差别：深色底/浅色底均优先用 theme.surface.l1
 *（深 rgba(38,28,19,0.72) / 浅 rgba(255,249,242,0.74)，与 spec 的
 * rgba(48,35,23,0.65) / rgba(255,250,244,0.82) 接近）；浅色边用
 * border.subtle（暖棕细边），未用 spec 的纯白高光边。
 */
export function BackButton({
  onPress,
  accessibilityLabel = '返回',
  icon = 'chevron-back',
  style,
  testID,
}: BackButtonProps) {
  const { theme, isDark } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={8}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: theme.surface.l1,
          borderColor: theme.border.subtle,
        },
        !isDark && theme.shadow.card,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Ionicons name={icon} size={20} color={theme.text.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  pressed: {
    opacity: 0.7,
  },
});
