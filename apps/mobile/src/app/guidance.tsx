import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, SecondaryButton, sharedStyles } from '@/components/AppChrome';
import { guidanceOptions } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function GuidanceScreen() {
  const insets = useSafeAreaInsets();
  const { messages, guidanceMessageId, setComposerDraft } = usePrototype();
  const [selected, setSelected] = useState<(typeof guidanceOptions)[number]['key']>('empathy');
  const [draft, setDraft] = useState(guidanceOptions[0].draft);
  const message = messages.find((item) => item.id === guidanceMessageId) ?? messages[0];

  const choose = (key: (typeof guidanceOptions)[number]['key']) => {
    const option = guidanceOptions.find((item) => item.key === key);
    if (!option) return;
    setSelected(key);
    setDraft(option.draft);
  };

  const checks = [
    {
      label: '回应了感受',
      passed: /累|感受|听起来|辛苦|理解/.test(draft),
    },
    {
      label: '没有替对方下结论',
      passed: !/你就是|你总是|你根本|一定是因为/.test(draft),
    },
    {
      label: '留有一个下一步',
      passed: /？|\?|一起|方便|明天|今晚/.test(draft),
    },
  ];

  const putInComposer = () => {
    setComposerDraft(draft);
    router.back();
  };

  const keepDraft = () => {
    setComposerDraft(draft);
    router.back();
  };

  return (
    <View style={styles.root}>
      <Pressable accessibilityLabel="关闭回应建议" onPress={() => router.back()} style={styles.backdrop} />
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom + 16, 24) }]}>
        <View style={styles.handle} />
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>帮你想怎么回应</Text>
            <Text style={styles.subtitle}>只有你能看到，不会通知林屿。</Text>
          </View>
          <Pressable accessibilityLabel="关闭" onPress={() => router.back()} style={styles.close}>
            <Ionicons name="close" size={21} color={colors.ink} />
          </Pressable>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
        >
          <View style={styles.quote}>
            <Text numberOfLines={3} style={styles.quoteText}>“{message.text}”</Text>
          </View>

          <Text style={styles.sectionTitle}>先选一个方向</Text>
          {guidanceOptions.map((option) => {
            const active = selected === option.key;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => choose(option.key)}
                style={({ pressed }) => [
                  styles.option,
                  active && styles.optionActive,
                  pressed && styles.pressed,
                ]}
              >
                <View style={[styles.optionIcon, { backgroundColor: option.tint }]}>
                  <Ionicons
                    name={option.icon as keyof typeof Ionicons.glyphMap}
                    size={21}
                    color={colors.lavenderDark}
                  />
                </View>
                <View style={styles.optionCopy}>
                  <Text style={styles.optionTitle}>{option.title}</Text>
                  <Text style={styles.optionSummary}>{option.summary}</Text>
                </View>
                <View style={[styles.radio, active && styles.radioActive]}>
                  {active ? <View style={styles.radioDot} /> : null}
                </View>
              </Pressable>
            );
          })}

          <Text style={styles.sectionTitle}>改成你的语气</Text>
          <TextInput
            accessibilityLabel="回应草稿"
            multiline
            value={draft}
            onChangeText={setDraft}
            style={[sharedStyles.input, styles.draftInput]}
          />

          <View style={styles.checkPanel}>
            <Text style={styles.checkTitle}>轻量检查</Text>
            <View style={styles.checkRow}>
              {checks.map((check) => (
                <View key={check.label} style={styles.check}>
                  <Ionicons
                    name={check.passed ? 'checkmark-circle' : 'ellipse-outline'}
                    size={16}
                    color={check.passed ? colors.mintDark : colors.inkSoft}
                  />
                  <Text style={[styles.checkText, check.passed && styles.checkTextPassed]}>
                    {check.label}
                  </Text>
                </View>
              ))}
            </View>
          </View>

          <PrimaryButton label="放到消息输入框" icon="arrow-forward" onPress={putInComposer} />
          <SecondaryButton label="保留草稿，先想一想" icon="bookmark-outline" onPress={keepDraft} />
          <Text style={styles.footnote}>检查只帮助你观察表达，不会给出分数或判断关系好坏。</Text>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    backgroundColor: 'rgba(39,34,61,0.24)',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  sheet: {
    width: '100%',
    maxWidth: 430,
    maxHeight: '92%',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    backgroundColor: colors.paper,
    paddingTop: spacing.x3,
    paddingHorizontal: spacing.x5,
    shadowColor: '#29233F',
    shadowOpacity: 0.18,
    shadowRadius: 32,
    shadowOffset: { width: 0, height: -12 },
    elevation: 14,
  },
  handle: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(47,43,66,0.12)',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.x4,
    gap: spacing.x3,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
  },
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    marginTop: 2,
  },
  close: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    gap: spacing.x3,
    paddingTop: spacing.x4,
    paddingBottom: spacing.x2,
  },
  quote: {
    borderRadius: 20,
    backgroundColor: colors.lavenderPale,
    padding: spacing.x4,
  },
  quoteText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
  },
  sectionTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    marginTop: spacing.x1,
  },
  option: {
    minHeight: 70,
    borderRadius: 20,
    paddingHorizontal: spacing.x3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: 'rgba(255,255,255,0.65)',
  },
  optionActive: {
    borderColor: 'rgba(111,116,216,0.42)',
    backgroundColor: 'rgba(241,239,255,0.86)',
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: {
    flex: 1,
    gap: 2,
  },
  optionTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  optionSummary: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(92,94,157,0.26)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: {
    borderColor: colors.lavender,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.lavender,
  },
  draftInput: {
    minHeight: 124,
    textAlignVertical: 'top',
  },
  checkPanel: {
    borderRadius: 20,
    padding: spacing.x3,
    backgroundColor: 'rgba(223,244,235,0.62)',
    gap: spacing.x2,
  },
  checkTitle: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  checkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  checkText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  checkTextPassed: {
    color: colors.mintDark,
  },
  footnote: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
    lineHeight: 16,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.74,
  },
});
