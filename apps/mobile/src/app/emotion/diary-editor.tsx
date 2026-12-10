import { Ionicons } from '@expo/vector-icons';
import * as ExpoRouter from 'expo-router';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  createDiaryTransport,
  type DiaryTransport,
} from '@/api/diaries';
import { useOptionalAuth } from '@/auth/AuthContext';
import { LinearGradient } from 'expo-linear-gradient';

import {
  ConfirmDialog,
  PageHeader,
  Screen,
} from '@/components/AppChrome';
import { manualKeyboardPadding, useKeyboardMetrics } from '@/components/keyboardOverlap';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

const MOOD_ROWS = [
  ['开心', '兴奋', '想念', '平静', '期待', '惬意'],
  ['疲惫', '委屈', '伤心', '焦虑', '生气', '迷茫'],
] as const;
const BODY_LINE_HEIGHT = 36;

type SearchParamsShape = {
  id?: string;
  entry_date?: string;
  title?: string;
  mood?: string;
  content?: string;
};

const useOptionalDiaryParams: () => SearchParamsShape =
  (ExpoRouter as { useLocalSearchParams?: () => SearchParamsShape })
    .useLocalSearchParams ?? (() => ({}));

function formatLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  const base = match
    ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
    : new Date();
  if (Number.isNaN(base.getTime())) {
    return formatLocalIsoDate(new Date());
  }
  base.setDate(base.getDate() + deltaDays);
  return formatLocalIsoDate(base);
}

export default function DiaryEditorScreen({
  transport: injectedTransport,
  entryId: propEntryId,
  initialDate,
  initialTitle,
  initialMood,
  initialContent,
  onSaved,
}: {
  transport?: DiaryTransport;
  entryId?: string;
  initialDate?: string;
  initialTitle?: string;
  initialMood?: string;
  initialContent?: string;
  onSaved?: () => void;
}) {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, theme), [themeColors, theme]);
  const params = useOptionalDiaryParams();
  const entryId = propEntryId ?? (typeof params.id === 'string' && params.id ? params.id : undefined);
  const auth = useOptionalAuth();
  const resolvedTransport = useMemo<DiaryTransport | null>(() => {
    if (injectedTransport) return injectedTransport;
    if (auth?.request) return createDiaryTransport(auth.request);
    return null;
  }, [auth, injectedTransport]);

  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const keyboardPadding = manualKeyboardPadding(
    Platform.OS,
    keyboardMetrics.visible,
    keyboardMetrics.height,
  );

  const [entryDate, setEntryDate] = useState(
    initialDate ??
      (typeof params.entry_date === 'string' && params.entry_date
        ? params.entry_date
        : formatLocalIsoDate(new Date())),
  );
  const [title, setTitle] = useState(
    initialTitle ?? (typeof params.title === 'string' ? params.title : ''),
  );
  const [mood, setMood] = useState<string | null>(
    initialMood ??
      (typeof params.mood === 'string' && params.mood ? params.mood : null),
  );
  const [content, setContent] = useState(
    initialContent ?? (typeof params.content === 'string' ? params.content : ''),
  );
  const [saving, setSaving] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bodyAreaHeight, setBodyAreaHeight] = useState(BODY_LINE_HEIGHT * 10);

  const ruledLineCount = Math.max(8, Math.floor(bodyAreaHeight / BODY_LINE_HEIGHT));

  const [paperTranslateY] = useState(() => new Animated.Value(0));
  const [paperScale] = useState(() => new Animated.Value(1));
  const [paperOpacity] = useState(() => new Animated.Value(1));
  const [stampOpacity] = useState(() => new Animated.Value(0));
  const [stampScale] = useState(() => new Animated.Value(1.4));

  const isIsoDateValid = /^\d{4}-\d{2}-\d{2}$/.test(entryDate.trim());
  const canSave = content.trim().length > 0 && isIsoDateValid && !saving && !archiving;

  const runArchiveAnimation = async () => {
    if (process.env.JEST_WORKER_ID) return;
    setArchiving(true);
    await new Promise<void>((resolve) => {
      Animated.sequence([
        Animated.parallel([
          Animated.timing(stampOpacity, {
            toValue: 1,
            duration: 240,
            useNativeDriver: true,
          }),
          Animated.spring(stampScale, {
            toValue: 1,
            friction: 6,
            tension: 90,
            useNativeDriver: true,
          }),
        ]),
        Animated.delay(220),
        Animated.parallel([
          Animated.timing(paperTranslateY, {
            toValue: -38,
            duration: 360,
            useNativeDriver: true,
          }),
          Animated.timing(paperScale, {
            toValue: 0.93,
            duration: 360,
            useNativeDriver: true,
          }),
          Animated.timing(paperOpacity, {
            toValue: 0.12,
            duration: 360,
            useNativeDriver: true,
          }),
        ]),
      ]).start(() => resolve());
    });
  };

  const handleSave = async () => {
    if (!canSave) return;
    if (!resolvedTransport) {
      setError('当前未连接账号，暂时无法存入云端日记抽屉。');
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const payload = {
        entry_date: entryDate.trim(),
        title: title.trim() || null,
        mood: mood || null,
        content: content.trim(),
      };
      if (entryId) {
        await resolvedTransport.update(entryId, payload);
      } else {
        await resolvedTransport.create(payload);
      }
      await runArchiveAnimation();
      onSaved?.();
      router.back();
    } catch {
      setError('保存日记失败，你的文字仍留在纸上，请检查网络后再试。');
    } finally {
      setSaving(false);
      setArchiving(false);
    }
  };

  const handleDelete = async () => {
    if (!entryId || !resolvedTransport || saving) return;
    setConfirmDeleteOpen(false);
    setSaving(true);
    setError(null);
    try {
      await resolvedTransport.remove(entryId);
      onSaved?.();
      router.back();
    } catch {
      setError('暂时没能删除这页日记，请稍后再试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll={false} padded={false} bottomInset={false} silkBackdrop>
      <KeyboardAvoidingView
        style={[
          styles.flex,
          {
            paddingBottom: keyboardPadding,
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.headerWrap}>
          <PageHeader
            title={entryId ? '重读与修改' : '写一页日记'}
            subtitle="钢笔落在暖米信纸上 · 只属于你自己"
            right={
              entryId ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="删除这页日记"
                  onPress={() => setConfirmDeleteOpen(true)}
                  style={styles.deleteBtn}
                >
                  <Ionicons name="trash-outline" size={18} color={themeColors.danger} />
                </Pressable>
              ) : null
            }
          />
        </View>

        <ScrollView
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.metaBar}>
            <View style={styles.dateRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="前一天"
                onPress={() => setEntryDate((prev) => shiftIsoDate(prev, -1))}
                style={styles.dateStepBtn}
              >
                <Ionicons name="chevron-back" size={14} color={theme.text.primary} />
              </Pressable>
              <TextInput
                accessibilityLabel="日记日期"
                value={entryDate}
                onChangeText={setEntryDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.text.secondary}
                maxLength={10}
                style={[styles.dateInput, !isIsoDateValid && styles.dateInputInvalid]}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="后一天"
                onPress={() => setEntryDate((prev) => shiftIsoDate(prev, 1))}
                style={styles.dateStepBtn}
              >
                <Ionicons name="chevron-forward" size={14} color={theme.text.primary} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setEntryDate(formatLocalIsoDate(new Date()))}
                style={styles.todayBtn}
              >
                <Text style={styles.todayBtnText}>今天</Text>
              </Pressable>
            </View>

            <View style={styles.moodGrid}>
              {MOOD_ROWS.map((row, rowIndex) => (
                <View key={rowIndex} style={styles.moodRow}>
                  {row.map((item) => {
                    const selected = mood === item;
                    return (
                      <Pressable
                        key={item}
                        accessibilityRole="button"
                        accessibilityLabel={`心情 ${item}`}
                        accessibilityState={{ selected }}
                        onPress={() => setMood((prev) => (prev === item ? null : item))}
                        style={[styles.moodPill, selected && styles.moodPillSelected]}
                      >
                        <Text
                          numberOfLines={1}
                          style={[
                            styles.moodPillText,
                            selected && styles.moodPillTextSelected,
                          ]}
                        >
                          {item}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </View>

          <Animated.View
            style={[
              styles.paperSheet,
              {
                opacity: paperOpacity,
                transform: [
                  { translateY: paperTranslateY },
                  { scale: paperScale },
                ],
              },
            ]}
          >
            <View style={styles.paperMarginRule} />

            <View style={styles.paperTopRow}>
              <Text allowFontScaling={false} style={styles.paperDateWatermark}>
                {entryDate || '日期'}
              </Text>
              {mood ? (
                <Text allowFontScaling={false} style={styles.paperMoodTag}>
                  心情 · {mood}
                </Text>
              ) : null}
            </View>

            <TextInput
              accessibilityLabel="日记标题（可选）"
              allowFontScaling={false}
              value={title}
              onChangeText={setTitle}
              placeholder="给这一页起个小标题（可选）"
              placeholderTextColor={themeColors.diaryInkSoft}
              maxLength={80}
              style={styles.paperTitleInput}
            />

            <View
              onLayout={(event) => {
                const measured = Math.round(event.nativeEvent.layout.height);
                if (measured > 0 && Math.abs(measured - bodyAreaHeight) > 2) {
                  setBodyAreaHeight(measured);
                }
              }}
              style={styles.bodyPaperArea}
            >
              <View pointerEvents="none" style={styles.ruledLinesOverlay}>
                {Array.from({ length: ruledLineCount }).map((_, index) => (
                  <View
                    key={index}
                    style={[
                      styles.ruledLine,
                      { top: (index + 1) * BODY_LINE_HEIGHT - 1 },
                    ]}
                  />
                ))}
              </View>

              <TextInput
                accessibilityLabel="日记正文"
                allowFontScaling={false}
                multiline
                value={content}
                onChangeText={setContent}
                placeholder="关上房门，把今晚真实的念头一字一句写在这张纸上"
                placeholderTextColor="rgba(110, 96, 83, 0.56)"
                selectionColor={themeColors.amber}
                style={styles.paperBodyInput}
              />
            </View>

            <Animated.View
              pointerEvents="none"
              style={[
                styles.archiveStamp,
                {
                  opacity: stampOpacity,
                  transform: [{ scale: stampScale }, { rotate: '-9deg' }],
                },
              ]}
            >
              <Text style={styles.archiveStampText}>已封存 · 私人抽屉</Text>
            </Animated.View>
          </Animated.View>

          {!isIsoDateValid ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              日期请使用 YYYY-MM-DD 格式（例如 2026-11-22）
            </Text>
          ) : null}
          {error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          ) : null}
        </ScrollView>

        <View
          style={[
            styles.bottomDock,
            {
              paddingBottom: keyboardMetrics.visible
                ? spacing.x2
                : Math.max(insets.bottom + 10, spacing.x3),
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            disabled={!canSave}
            onPress={() => void handleSave()}
            style={({ pressed }) => [
              styles.saveCta,
              {
                backgroundColor: canSave ? theme.accent.cta[1] : theme.accent.ctaDisabledBg,
              },
              canSave && theme.shadow.ctaBloom,
              pressed && canSave && styles.saveCtaPressed,
            ]}
          >
            {canSave ? (
              <LinearGradient
                colors={theme.accent.cta}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
              />
            ) : null}
            {canSave ? <View pointerEvents="none" style={styles.ctaTopHighlight} /> : null}
            <Ionicons
              name="bookmark-outline"
              size={18}
              color={canSave ? theme.text.onCta : theme.accent.ctaDisabledText}
            />
            <Text
              style={[
                styles.saveCtaText,
                { color: canSave ? theme.text.onCta : theme.accent.ctaDisabledText },
              ]}
            >
              {archiving
                ? '正在封存入抽屉…'
                : saving
                  ? '正在保存…'
                  : entryId
                    ? '更新这一页'
                    : '存档入日记抽屉'}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="确认删除这一页日记？"
        body="删除后无法恢复，纸上的文字会被彻底清空。"
        confirmLabel="确认删除"
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
  flex: {
    flex: 1,
  },
  headerWrap: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x3,
    paddingBottom: spacing.x2,
  },
  deleteBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.medium,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: 'rgba(224, 122, 122, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: spacing.x5,
    paddingBottom: spacing.x5,
    gap: spacing.x3,
    flexGrow: 1,
  },
  metaBar: {
    gap: spacing.x2,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  dateStepBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.small,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateInput: {
    flex: 1,
    minHeight: 34,
    borderRadius: radius.small,
    backgroundColor: theme.surface.l1,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    paddingHorizontal: spacing.x3,
    color: theme.text.primary,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  dateInputInvalid: {
    borderColor: colors.danger,
  },
  todayBtn: {
    height: 34,
    borderRadius: radius.small,
    backgroundColor: colors.amberSoft,
    paddingHorizontal: spacing.x3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayBtnText: {
    color: theme.text.accent,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  moodGrid: {
    gap: 6,
    paddingVertical: 2,
  },
  moodRow: {
    flexDirection: 'row',
    gap: 6,
  },
  moodPill: {
    flex: 1,
    minHeight: 32,
    borderRadius: radius.pill,
    backgroundColor: theme.surface.l2,
    borderWidth: 1,
    borderColor: theme.border.subtle,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodPillSelected: {
    backgroundColor: colors.amberSoft,
    borderColor: theme.border.selected,
  },
  moodPillText: {
    color: theme.text.secondary,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  moodPillTextSelected: {
    color: theme.text.accent,
    fontWeight: '700',
  },
  paperSheet: {
    flex: 1,
    minHeight: 380,
    borderRadius: radius.medium,
    backgroundColor: theme.paper.bg,
    borderWidth: 0.5,
    borderColor: theme.paper.border,
    paddingTop: spacing.x4,
    paddingBottom: spacing.x5,
    paddingRight: spacing.x4,
    paddingLeft: spacing.x7,
    gap: spacing.x2,
    overflow: 'hidden',
    ...theme.shadow.card,
  },
  paperMarginRule: {
    position: 'absolute',
    left: 24,
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: theme.paper.rule,
  },
  ruledLinesOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  ruledLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: theme.paper.rule,
  },
  paperTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 4,
    borderBottomWidth: 1,
    borderBottomColor: theme.paper.rule,
  },
  paperDateWatermark: {
    color: colors.diaryInkSoft,
    fontFamily: fonts.handwriting,
    fontSize: 16,
  },
  paperMoodTag: {
    color: colors.diaryInkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  paperTitleInput: {
    color: theme.paper.ink,
    fontFamily: fonts.handwriting,
    fontSize: 23,
    lineHeight: 32,
    includeFontPadding: false,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: theme.paper.rule,
  },
  bodyPaperArea: {
    flex: 1,
    minHeight: BODY_LINE_HEIGHT * 8,
    position: 'relative',
  },
  paperBodyInput: {
    flex: 1,
    minHeight: BODY_LINE_HEIGHT * 8,
    color: theme.paper.ink,
    fontFamily: fonts.handwriting,
    fontSize: 20,
    lineHeight: BODY_LINE_HEIGHT,
    includeFontPadding: false,
    textAlignVertical: 'top',
    paddingTop: 6,
    paddingBottom: 0,
  },
  archiveStamp: {
    position: 'absolute',
    right: 22,
    bottom: 24,
    borderWidth: 2,
    borderColor: theme.semantic.sealCore,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: 'rgba(244, 236, 224, 0.92)',
  },
  archiveStampText: {
    color: theme.semantic.sealCore,
    fontFamily: fonts.display,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 1,
  },
  errorText: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
  },
  bottomDock: {
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.border.subtle,
    backgroundColor: theme.surface.l1,
  },
  saveCta: {
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    // v4 fixup（票03遗留）：投影载体不带 overflow:'hidden'（会裁 ctaBloom）。
  },
  // v4 fixup（票03遗留）：CTA 顶部 1px 奶白内高光（同 AppChrome PrimaryButton）。
  ctaTopHighlight: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 1,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 250, 232, 0.55)',
  },
  saveCtaText: {
    fontFamily: fonts.body,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
  },
  saveCtaPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
});
