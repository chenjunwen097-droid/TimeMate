import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PageHeader,
  PrimaryButton,
  Screen,
  SectionTitle,
  useSharedStyles,
} from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import { fonts, radius, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

const tagOptions = ['想念', '开心', '委屈', '疲惫', '期待', '焦虑', '平静', '生气', '安心', '其他'];

export default function TagsScreen() {
  const { isDark, colors: themeColors } = useTheme();
  const dynamicShared = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const {
    primaryTags,
    supportingTags,
    togglePrimaryTag,
    toggleSupportingTag,
    customTag,
    setCustomTag,
  } = usePrototype();
  const insets = useSafeAreaInsets();
  const [saved, setSaved] = useState(false);

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="我的情绪标签" subtitle="先用几个词，把感受放到手心里" />

      <View style={styles.section}>
        <SectionTitle title="现在最主要的感受" hint="选一个" />
        <View style={styles.tags}>
          {tagOptions.map((tag) => (
            <Pressable
              key={tag}
              onPress={() => togglePrimaryTag(tag)}
              accessibilityRole="button"
              accessibilityState={{ selected: primaryTags.includes(tag) }}
              style={[
                styles.tag,
                primaryTags.includes(tag) && styles.primarySelected,
              ]}
            >
              <Text style={[styles.tagText, primaryTags.includes(tag) && styles.primaryText]}>
                {tag}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.section}>
        <SectionTitle title="还有什么" hint={`${supportingTags.length}/3`} />
        <View style={styles.tags}>
          {tagOptions.slice(0, -1).map((tag) => (
            <Pressable
              key={tag}
              onPress={() => toggleSupportingTag(tag)}
              accessibilityRole="button"
              accessibilityState={{ selected: supportingTags.includes(tag) }}
              style={[
                styles.tag,
                supportingTags.includes(tag) && styles.supportingSelected,
              ]}
            >
              <Text
                style={[
                  styles.tagText,
                  supportingTags.includes(tag) && styles.supportingText,
                ]}
              >
                {tag}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={styles.customRow}>
        <TextInput
          accessibilityLabel="自定义情绪标签"
          maxLength={12}
          value={customTag}
          onChangeText={setCustomTag}
          placeholder="写一个只属于你的词"
          placeholderTextColor={themeColors.inkSoft}
          style={[dynamicShared.input, styles.customInput]}
        />
        <View style={styles.counter}>
          <Text style={styles.counterText}>{customTag.length}/12</Text>
        </View>
      </View>

      {saved ? (
        <View style={styles.saved}>
          <Ionicons name="checkmark-circle" size={18} color={themeColors.mintDark} />
          <Text style={styles.savedText}>今天的标签已经收好，只对你自己可见。</Text>
        </View>
      ) : null}
      <PrimaryButton
        label={saved ? '已保存' : '保存今天的标签'}
        icon="bookmark-outline"
        onPress={() => setSaved(true)}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
    },
    section: {
      gap: spacing.x2,
    },
    tags: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.x2,
    },
    tag: {
      minHeight: 36,
      paddingHorizontal: spacing.x3,
      borderRadius: 999,
      justifyContent: 'center',
      backgroundColor: colors.glassSurface,
      borderWidth: 1,
      borderColor: colors.glassBorder,
    },
    primarySelected: {
      backgroundColor: colors.amber,
      borderColor: colors.amber,
    },
    supportingSelected: {
      backgroundColor: colors.peachPale,
      borderColor: colors.peach,
    },
    tagText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 14,
      fontWeight: '600',
    },
    primaryText: {
      color: colors.amberOn,
    },
    supportingText: {
      color: colors.ink,
    },
    customRow: {
      position: 'relative',
    },
    customInput: {
      paddingRight: 58,
    },
    counter: {
      position: 'absolute',
      right: spacing.x3,
      top: 17,
      borderRadius: radius.pill,
      backgroundColor: colors.amberSoft,
      paddingHorizontal: spacing.x2,
      paddingVertical: 2,
    },
    counterText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 10,
      fontWeight: '600',
    },
    saved: {
      minHeight: 38,
      borderRadius: 18,
      backgroundColor: isDark ? 'rgba(108, 163, 142, 0.18)' : 'rgba(223, 244, 235, 0.86)',
      borderWidth: 1,
      borderColor: isDark ? 'rgba(134, 190, 169, 0.35)' : 'rgba(77, 130, 109, 0.25)',
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.x4,
      gap: spacing.x2,
    },
    savedText: {
      color: colors.mintDark,
      fontFamily: fonts.body,
      ...typeScale.small,
    },
  });
