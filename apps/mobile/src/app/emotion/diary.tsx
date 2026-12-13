import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as ExpoRouter from 'expo-router';
import { router, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  createDiaryTransport,
  type DiaryEntry,
  type DiaryTransport,
} from '@/api/diaries';
import { useOptionalAuth } from '@/auth/AuthContext';
import {
  EmptyState,
  PageHeader,
  Screen,
  SecondaryButton,
} from '@/components/AppChrome';
import { CtaTopHighlight } from '@/components/ui/CtaTopHighlight';
import { GlassCard } from '@/components/ui/GlassCard';
import { PrivacyBanner } from '@/components/ui/PrivacyBanner';
import { fonts, radius, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

function useFallbackFocusEffect(effect: () => void) {
  useEffect(effect, [effect]);
}

const useOptionalFocusEffect: (effect: () => void) => void =
  (ExpoRouter as { useFocusEffect?: (effect: () => void) => void })
    .useFocusEffect ?? useFallbackFocusEffect;

export default function DiaryScreen({
  transport: injectedTransport,
}: {
  transport?: DiaryTransport;
}) {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, theme), [themeColors, theme]);
  const auth = useOptionalAuth();
  const isGuest = !injectedTransport && (!auth?.user || auth.guestMode);
  const resolvedTransport = useMemo<DiaryTransport | null>(() => {
    if (injectedTransport) return injectedTransport;
    if (auth?.user && !auth.guestMode) return createDiaryTransport(auth.request);
    return null;
  }, [auth, injectedTransport]);

  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(Boolean(resolvedTransport));
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadEntries = useCallback(async () => {
    if (!resolvedTransport) {
      setLoading(false);
      return;
    }
    setLoadError(null);
    try {
      const list = await resolvedTransport.list();
      setEntries(Array.isArray(list) ? list : []);
    } catch {
      setLoadError('没能打开日记抽屉，请检查网络后重试。');
    } finally {
      setLoading(false);
    }
  }, [resolvedTransport]);

  useOptionalFocusEffect(
    useCallback(() => {
      void loadEntries();
    }, [loadEntries]),
  );

  const openNewDiary = () => {
    router.push('/emotion/diary-editor' as Href);
  };

  const openEntry = (entry: DiaryEntry) => {
    router.push({
      pathname: '/emotion/diary-editor',
      params: {
        id: entry.id,
        entry_date: entry.entry_date,
        title: entry.title ?? '',
        mood: entry.mood ?? '',
        content: entry.content,
      },
    } as unknown as Href);
  };

  return (
    <Screen silkBackdrop style={styles.screen}>
      <View style={styles.headerBlock}>
        <PageHeader
          title="私人日记本"
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="写日记"
              onPress={openNewDiary}
              style={({ pressed }) => [styles.writeBtn, pressed && styles.pressed]}
            >
              <Ionicons name="create-outline" size={16} color={theme.text.onCta} />
              <Text style={styles.writeBtnText}>写日记</Text>
            </Pressable>
          }
        />
        <Text style={styles.headerSubtitle}>
          台灯下的秘密信纸 · 不会同步给伴侣
        </Text>
      </View>

      {/* P5：隐私横幅收敛为共享 PrivacyBanner（L1 静谧层）。 */}
      <PrivacyBanner
        icon="lock-closed"
        text={`仅你个人可见 · 共有 ${entries.length} 页私密存档`}
      />

      {isGuest ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="book-outline"
            title="访客模式没有云端日记"
            body={'登录后写的日记会存进只属于你的抽屉\n访客模式下不会保存，避免写了却丢掉'}
          />
        </View>
      ) : loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={themeColors.amber} />
          <Text style={styles.loadingText}>正在轻轻拉开书桌抽屉…</Text>
        </View>
      ) : loadError ? (
        <GlassCard variant="secondary" level={1} style={styles.errorBox}>
          <Ionicons name="cloud-offline-outline" size={24} color={themeColors.danger} />
          <Text style={styles.errorTitle}>{loadError}</Text>
          <SecondaryButton
            label="重新读取"
            icon="refresh-outline"
            onPress={() => {
              setLoading(true);
              void loadEntries();
            }}
          />
        </GlassCard>
      ) : entries.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon="book-outline"
            title="抽屉里还是空的"
            body={'睡前写几行只留给自己的话\n它会安静地留在温暖信纸上'}
          />
          <Pressable
            accessibilityRole="button"
            onPress={openNewDiary}
            style={({ pressed }) => [
              styles.emptyCta,
              { backgroundColor: theme.accent.cta[1] },
              theme.shadow.ctaBloom,
              pressed && styles.emptyCtaPressed,
            ]}
          >
            <LinearGradient
              colors={theme.accent.cta}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
            />
            <CtaTopHighlight />
            <Ionicons name="pencil-outline" size={18} color={theme.text.onCta} />
            <Text style={[styles.emptyCtaText, { color: theme.text.onCta }]}>
              铺开第一页信纸
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.list}>
          {entries.map((entry) => (
            <Pressable
              key={entry.id}
              accessibilityRole="button"
              accessibilityLabel={`查看日记 ${entry.entry_date}${entry.title ? ` ${entry.title}` : ''}`}
              onPress={() => openEntry(entry)}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <GlassCard variant="secondary" level={2} style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.dateBadge}>
                    <Ionicons name="calendar-outline" size={12} color={theme.text.accent} />
                    <Text style={styles.dateText}>{entry.entry_date}</Text>
                  </View>
                  {entry.mood ? (
                    <View style={styles.moodBadge}>
                      <Text style={styles.moodText}>{entry.mood}</Text>
                    </View>
                  ) : null}
                  <View style={styles.spacer} />
                  <Ionicons name="chevron-forward" size={16} color={theme.text.secondary} />
                </View>

                {entry.title ? (
                  <Text numberOfLines={1} style={styles.entryTitle}>
                    {entry.title}
                  </Text>
                ) : null}

                <View style={styles.paperSnippet}>
                  <View style={styles.paperMarginRule} />
                  <Text numberOfLines={3} style={styles.paperSnippetText}>
                    {entry.content}
                  </Text>
                </View>
              </GlassCard>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
    },
    headerBlock: {
      gap: 2,
    },
    headerSubtitle: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      ...typeScale.small,
      textAlign: 'center',
      marginTop: 2,
      marginBottom: spacing.x1,
    },
    writeBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      backgroundColor: theme.accent.cta[1],
      borderRadius: radius.medium,
      paddingHorizontal: spacing.x3,
      minWidth: 84,
      minHeight: 36,
      marginBottom: 4,
    },
    writeBtnText: {
      color: theme.text.onCta,
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '700',
    },
    centerBox: {
      minHeight: 240,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x3,
    },
    loadingText: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      fontSize: 13,
    },
    errorBox: {
      padding: spacing.x5,
      alignItems: 'center',
      gap: spacing.x3,
    },
    errorTitle: {
      color: theme.text.primary,
      fontFamily: fonts.body,
      fontSize: 14,
      textAlign: 'center',
    },
    emptyWrap: {
      gap: spacing.x4,
      paddingTop: spacing.x3,
    },
    emptyCta: {
      minHeight: 50,
      borderRadius: radius.pill,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x2,
      // v4 fixup（票03遗留）：投影载体不带 overflow:'hidden'（会裁 ctaBloom）。
    },
    emptyCtaText: {
      fontFamily: fonts.body,
      fontSize: 15,
      lineHeight: 22,
      fontWeight: '700',
    },
    emptyCtaPressed: {
      opacity: 0.9,
      transform: [{ scale: 0.985 }],
    },
    list: {
      gap: spacing.x3,
    },
    card: {
      padding: spacing.x3,
      gap: spacing.x2,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x2,
    },
    dateBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: radius.small,
      backgroundColor: theme.surface.nested,
      paddingHorizontal: spacing.x2,
      paddingVertical: 4,
    },
    dateText: {
      color: theme.text.primary,
      fontFamily: fonts.body,
      fontSize: 12,
      fontWeight: '600',
    },
    moodBadge: {
      borderRadius: radius.pill,
      backgroundColor: colors.amberSoft,
      paddingHorizontal: spacing.x2,
      paddingVertical: 3,
    },
    moodText: {
      color: theme.text.accent,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '600',
    },
    spacer: {
      flex: 1,
    },
    entryTitle: {
      color: theme.text.primary,
      fontFamily: fonts.display,
      ...typeScale.subtitle,
    },
    paperSnippet: {
      borderRadius: radius.medium,
      backgroundColor: theme.paper.bg,
      borderWidth: 0.5,
      borderColor: theme.paper.border,
      paddingVertical: spacing.x2,
      paddingHorizontal: spacing.x3,
      paddingLeft: spacing.x4,
      overflow: 'hidden',
    },
    paperMarginRule: {
      position: 'absolute',
      left: 10,
      top: 0,
      bottom: 0,
      width: 1.5,
      backgroundColor: theme.paper.rule,
    },
    paperSnippetText: {
      color: theme.paper.ink,
      fontFamily: fonts.handwriting,
      fontSize: 18,
      lineHeight: 26,
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.99 }],
    },
  });
