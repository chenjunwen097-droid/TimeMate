import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeContext';

interface PrivacyBannerProps {
  /** 左侧图标，默认锁形；成功类横幅可传 'checkmark-circle' 等。 */
  icon?: keyof typeof Ionicons.glyphMap;
  /** 图标色，默认 theme.text.accent（微弱琥珀点缀）。 */
  iconColor?: string;
  text: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

/**
 * 收敛后的隐私声明 / 状态横幅（P5，ui.md §3.2）。
 * 严格归入 L1 静谧层：均匀 surface.l1 填充 + border.subtle 细边，
 * 左侧图标放在 nested 凹槽小方块里作微弱琥珀点缀，两端不叠加高亮光团。
 */
export function PrivacyBanner({
  icon = 'lock-closed',
  iconColor,
  text,
  style,
  textStyle,
  testID,
}: PrivacyBannerProps) {
  const { theme } = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.banner,
        {
          backgroundColor: theme.surface.l1,
          borderColor: theme.border.subtle,
        },
        style,
      ]}
    >
      <View style={[styles.iconChip, { backgroundColor: theme.surface.nested }]}>
        <Ionicons name={icon} size={14} color={iconColor ?? theme.text.accent} />
      </View>
      <Text style={[styles.text, { color: theme.text.secondary }, textStyle]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
  },
  iconChip: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12,
    lineHeight: 17,
  },
});
