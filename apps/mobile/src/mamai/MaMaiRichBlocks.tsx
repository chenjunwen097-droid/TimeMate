import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type {
  MaMaiDraftCard,
  MaMaiQuestionBlock,
  MaMaiTableBlock,
} from '@/api/mamai';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

const OTHER_OPTION_KEY = '__other__';

export function MaMaiTableView({ table }: { table: MaMaiTableBlock }) {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  if (!table.headers.length || !table.rows.length) return null;
  return (
    <View accessibilityLabel="麦麦对比表格" style={styles.tableCard}>
      <View style={styles.tableHeaderRow}>
        {table.headers.map((header, idx) => (
          <View
            key={`${header}-${idx}`}
            style={[
              styles.tableCell,
              idx === 0 && styles.tableFirstCell,
              idx > 0 && styles.tableCellBorder,
            ]}
          >
            <Text style={styles.tableHeaderText}>{header}</Text>
          </View>
        ))}
      </View>
      {table.rows.map((row, rowIdx) => (
        <View
          key={`row-${rowIdx}`}
          style={[styles.tableRow, rowIdx % 2 === 1 && styles.tableRowAlt]}
        >
          {table.headers.map((_, colIdx) => (
            <View
              key={`cell-${rowIdx}-${colIdx}`}
              style={[
                styles.tableCell,
                colIdx === 0 && styles.tableFirstCell,
                colIdx > 0 && styles.tableCellBorder,
              ]}
            >
              <Text
                style={[
                  styles.tableCellText,
                  colIdx === 0 && styles.tableFirstCellText,
                ]}
              >
                {row[colIdx] ?? ''}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

export function MaMaiQuestionGroupView({
  questions,
  disabled = false,
  onSubmitAnswers,
}: {
  questions: MaMaiQuestionBlock[];
  disabled?: boolean;
  onSubmitAnswers: (formattedText: string) => void;
}) {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  const [selectedByQ, setSelectedByQ] = useState<Record<string, string[]>>({});
  const [otherTextByQ, setOtherTextByQ] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);

  const hasSelection = useMemo(
    () =>
      questions.some((question) => {
        const picked = selectedByQ[question.id] ?? [];
        if (picked.some((item) => item !== OTHER_OPTION_KEY)) return true;
        if (picked.includes(OTHER_OPTION_KEY)) {
          return Boolean((otherTextByQ[question.id] ?? '').trim());
        }
        return false;
      }),
    [otherTextByQ, questions, selectedByQ],
  );

  if (!questions.length) return null;

  const toggleOption = (question: MaMaiQuestionBlock, optionValue: string) => {
    if (submitted || disabled) return;
    setSelectedByQ((current) => {
      const existing = current[question.id] ?? [];
      if (question.allow_multiple) {
        const next = existing.includes(optionValue)
          ? existing.filter((item) => item !== optionValue)
          : [...existing, optionValue];
        return { ...current, [question.id]: next };
      }
      return {
        ...current,
        [question.id]: existing.includes(optionValue) ? [] : [optionValue],
      };
    });
  };

  const handleSubmit = () => {
    if (submitted || disabled || !hasSelection) return;
    const lines: string[] = [];
    questions.forEach((question, index) => {
      const picked = selectedByQ[question.id] ?? [];
      const answers = picked
        .map((item) => {
          if (item === OTHER_OPTION_KEY) {
            const custom = (otherTextByQ[question.id] ?? '').trim();
            return custom ? `其他：${custom}` : '';
          }
          return item;
        })
        .filter(Boolean);
      if (answers.length > 0) {
        lines.push(`${index + 1}. ${question.title}：${answers.join('、')}`);
      }
    });
    if (lines.length === 0) return;
    setSubmitted(true);
    onSubmitAnswers(`【我的选择】\n${lines.join('\n')}`);
  };

  return (
    <View accessibilityLabel="麦麦选择卡片" style={styles.questionGroupCard}>
      {questions.map((question, qIndex) => {
        const picked = selectedByQ[question.id] ?? [];
        const otherSelected = picked.includes(OTHER_OPTION_KEY);
        return (
          <View
            key={question.id}
            style={[styles.questionBlock, qIndex > 0 && styles.questionBlockDivider]}
          >
            <View style={styles.questionHeader}>
              <Text style={styles.questionTitle}>
                {qIndex + 1}. {question.title}
              </Text>
              <View style={styles.modeTag}>
                <Text style={styles.modeTagText}>
                  {question.allow_multiple ? '可多选' : '单选'}
                </Text>
              </View>
            </View>
            <View style={styles.optionsList}>
              {question.options.map((option) => {
                const active = picked.includes(option);
                return (
                  <Pressable
                    key={option}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled: submitted }}
                    disabled={submitted || disabled}
                    onPress={() => toggleOption(question, option)}
                    style={({ pressed }) => [
                      styles.optionRow,
                      active && styles.optionRowActive,
                      pressed && !submitted && styles.pressed,
                    ]}
                  >
                    <View
                      style={[
                        question.allow_multiple ? styles.checkSquare : styles.radioCircle,
                        active && styles.indicatorActive,
                      ]}
                    >
                      {active ? (
                        <Ionicons
                          name="checkmark"
                          size={12}
                          color={themeColors.amberOn}
                        />
                      ) : null}
                    </View>
                    <Text
                      style={[
                        styles.optionText,
                        active && styles.optionTextActive,
                      ]}
                    >
                      {option}
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`其他选项：${question.title}`}
                accessibilityState={{ selected: otherSelected, disabled: submitted }}
                disabled={submitted || disabled}
                onPress={() => toggleOption(question, OTHER_OPTION_KEY)}
                style={({ pressed }) => [
                  styles.optionRow,
                  otherSelected && styles.optionRowActive,
                  pressed && !submitted && styles.pressed,
                ]}
              >
                <View
                  style={[
                    question.allow_multiple ? styles.checkSquare : styles.radioCircle,
                    otherSelected && styles.indicatorActive,
                  ]}
                >
                  {otherSelected ? (
                    <Ionicons name="checkmark" size={12} color={themeColors.amberOn} />
                  ) : null}
                </View>
                <Text
                  style={[
                    styles.optionText,
                    otherSelected && styles.optionTextActive,
                  ]}
                >
                  其他（自己描述）
                </Text>
              </Pressable>

              {otherSelected ? (
                <TextInput
                  accessibilityLabel={`其他补充：${question.title}`}
                  editable={!submitted && !disabled}
                  multiline
                  placeholder={question.other_placeholder || '简单说说你自己的想法…'}
                  placeholderTextColor="#7D7368"
                  style={styles.otherInput}
                  value={otherTextByQ[question.id] ?? ''}
                  onChangeText={(text) =>
                    setOtherTextByQ((current) => ({
                      ...current,
                      [question.id]: text,
                    }))
                  }
                />
              ) : null}
            </View>
          </View>
        );
      })}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="发送回答给麦麦"
        disabled={submitted || disabled || !hasSelection}
        onPress={handleSubmit}
        style={({ pressed }) => [
          styles.submitAnswersBtn,
          (submitted || disabled || !hasSelection) && styles.submitAnswersBtnDisabled,
          pressed && hasSelection && !submitted && styles.pressed,
        ]}
      >
        <Text style={styles.submitAnswersText}>
          {submitted ? '已发送给麦麦' : '发送回答给麦麦'}
        </Text>
      </Pressable>
    </View>
  );
}

export function MaMaiDraftCardsView({
  draftCards,
  onFill,
}: {
  draftCards: MaMaiDraftCard[];
  onFill: (text: string) => void;
}) {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  if (!draftCards.length) return null;
  return (
    <View accessibilityLabel="麦麦回复草稿列表" style={styles.draftList}>
      {draftCards.map((card, index) => (
        <View key={`${card.label}-${index}`} style={styles.draftCard}>
          <View style={styles.draftHeader}>
            <View style={styles.draftLabelBadge}>
              <Text style={styles.draftLabelText}>{card.label}</Text>
            </View>
          </View>
          <Text style={styles.draftText}>「{card.text}」</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              index === 0 ? '填入聊天输入框' : `填入聊天输入框：${card.label}`
            }
            onPress={() => onFill(card.text)}
            style={({ pressed }) => [pressed && styles.pressed]}
          >
            {/* P4：紧凑版主 CTA 琥珀金渐变，无外发光投影 */}
            <LinearGradient
              colors={theme.accent.cta}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.fillButton}
            >
              <Ionicons
                name="return-down-back-outline"
                size={14}
                color={theme.text.onCta}
              />
              <Text style={styles.fillButtonText}>填入聊天输入框</Text>
            </LinearGradient>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
    tableCard: {
      marginTop: spacing.x2,
      borderRadius: 12,
      overflow: 'hidden',
      // v4 fixup（票06同规）：气泡内卡走 nested 凹槽 + border.subtle，深浅同步
      backgroundColor: theme.surface.nested,
      borderWidth: 1,
      borderColor: theme.border.subtle,
    },
    tableHeaderRow: {
      flexDirection: 'row',
      backgroundColor: colors.amberSoft,
      borderBottomWidth: 1,
      borderBottomColor: theme.border.subtle,
    },
    tableRow: {
      flexDirection: 'row',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.border.subtle,
    },
    tableRowAlt: {
      backgroundColor:
        theme.mode === 'dark' ? 'rgba(255, 255, 255, 0.02)' : 'rgba(217, 154, 78, 0.04)',
    },
    tableCell: {
      flex: 1.4,
      paddingHorizontal: spacing.x2,
      paddingVertical: 7,
      justifyContent: 'center',
    },
    tableFirstCell: {
      flex: 0.9,
    },
    tableCellBorder: {
      borderLeftWidth: StyleSheet.hairlineWidth,
      borderLeftColor: theme.border.subtle,
    },
    tableHeaderText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '700',
    },
    tableCellText: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 11,
      lineHeight: 16,
    },
    tableFirstCellText: {
      color: colors.amberAccentText,
      fontWeight: '600',
    },
    questionGroupCard: {
      marginTop: spacing.x2,
      borderRadius: 14,
      // v4 fixup（票06同规）：气泡内卡走 nested 凹槽 + border.subtle，深浅同步
      backgroundColor: theme.surface.nested,
      borderWidth: 1,
      borderColor: theme.border.subtle,
      padding: spacing.x3,
      gap: spacing.x3,
    },
    questionBlock: {
      gap: spacing.x2,
    },
    questionBlockDivider: {
      paddingTop: spacing.x2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.border.subtle,
    },
    questionHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.x2,
    },
    questionTitle: {
      flex: 1,
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 18,
      fontWeight: '700',
    },
    modeTag: {
      borderRadius: radius.pill,
      backgroundColor: colors.amberSoft,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    modeTagText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 10,
      fontWeight: '700',
    },
    optionsList: {
      gap: 6,
    },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x2,
      paddingHorizontal: spacing.x2,
      paddingVertical: 8,
      borderRadius: 10,
      // v4 fixup：nested 卡内可点选项抬一层走 L1
      backgroundColor: theme.surface.l1,
      borderWidth: 1,
      borderColor: theme.border.subtle,
    },
    optionRowActive: {
      backgroundColor: colors.amberSoft,
      borderColor: colors.amber,
    },
    radioCircle: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: colors.inkSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkSquare: {
      width: 16,
      height: 16,
      borderRadius: 4,
      borderWidth: 1.5,
      borderColor: colors.inkSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    indicatorActive: {
      backgroundColor: colors.amber,
      borderColor: colors.amber,
    },
    optionText: {
      flex: 1,
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 17,
    },
    optionTextActive: {
      color: colors.amberAccentText,
      fontWeight: '600',
    },
    otherInput: {
      minHeight: 40,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: theme.border.subtle,
      // v4 fixup：nested 卡内输入面走 L1（与票06输入框同规）
      backgroundColor: theme.surface.l1,
      paddingHorizontal: spacing.x3,
      paddingVertical: 8,
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 17,
    },
    submitAnswersBtn: {
      minHeight: 36,
      borderRadius: 10,
      backgroundColor: colors.amber,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.x3,
    },
    submitAnswersBtnDisabled: {
      opacity: 0.45,
    },
    submitAnswersText: {
      color: colors.amberOn,
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '700',
    },
    draftList: {
      marginTop: spacing.x2,
      gap: spacing.x2,
    },
    draftCard: {
      padding: spacing.x3,
      borderRadius: 12,
      // P4：外层建议卡组已是 L2，此处内层卡用 nested 凹槽清晰分隔
      backgroundColor: theme.surface.nested,
      borderWidth: 1,
      borderColor: theme.border.subtle,
      gap: spacing.x2,
    },
    draftHeader: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    draftLabelBadge: {
      borderRadius: radius.pill,
      backgroundColor: colors.amberSoft,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    draftLabelText: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 10,
      fontWeight: '700',
    },
    draftText: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 18,
    },
    fillButton: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: spacing.x3,
      paddingVertical: 7,
      borderRadius: 10,
      // P4：背景由 LinearGradient 的 theme.accent.cta 提供，无投影
    },
    fillButtonText: {
      color: theme.text.onCta,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '700',
    },
    pressed: {
      opacity: 0.78,
    },
  });
