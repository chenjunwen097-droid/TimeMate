import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PageHeader, PrimaryButton, Screen, SectionTitle, sharedStyles } from '@/components/AppChrome';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const tagOptions = ['想念', '开心', '委屈', '疲惫', '期待', '焦虑', '平静', '生气', '安心', '其他'];

export default function TagsScreen() {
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
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="我的情绪标签" subtitle="先用几个词，把感受放到手心里" />

      <View>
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
              <Text style={[styles.tagText, primaryTags.includes(tag) && styles.primaryText]}>{tag}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View>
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
              <Text style={styles.tagText}>{tag}</Text>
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
          placeholderTextColor="rgba(102,99,126,0.55)"
          style={[sharedStyles.input, styles.customInput]}
        />
        <View style={styles.counter}>
          <Text style={styles.counterText}>{customTag.length}/12</Text>
        </View>
      </View>

      {saved ? (
        <View style={styles.saved}>
          <Ionicons name="checkmark-circle" size={18} color={colors.mintDark} />
          <Text style={styles.savedText}>今天的标签已经收好，只对你自己可见。</Text>
        </View>
      ) : null}
      <PrimaryButton label={saved ? '已保存' : '保存今天的标签'} icon="bookmark-outline" onPress={() => setSaved(true)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x3,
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
    backgroundColor: 'rgba(255,255,255,0.7)',
    borderWidth: 1,
    borderColor: 'rgba(85,88,150,0.09)',
  },
  primarySelected: {
    backgroundColor: colors.lavender,
    borderColor: colors.lavender,
  },
  supportingSelected: {
    backgroundColor: colors.peachPale,
    borderColor: 'rgba(212,126,111,0.25)',
  },
  tagText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '600',
  },
  primaryText: {
    color: colors.white,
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
    backgroundColor: colors.lavenderPale,
    paddingHorizontal: spacing.x2,
    paddingVertical: 2,
  },
  counterText: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  saved: {
    minHeight: 38,
    borderRadius: 18,
    backgroundColor: 'rgba(223,244,235,0.86)',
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
