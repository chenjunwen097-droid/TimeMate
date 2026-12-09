import { Ionicons } from '@expo/vector-icons';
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
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { fonts, radius, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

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
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const auth = useOptionalAuth();
  const resolvedTransport = useMemo<DiaryTransport | null>(() => {
    if (injectedTransport) return injectedTransport;
    if (auth?.request) return createDiaryTransport(auth.request);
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
              <Ionicons name="create-outline" size={16} color={themeColors.amberOn} />
              <Text style={styles.writeBtnText}>写日记</Text>
            </Pressable>
          }
        />
        <Text style={styles.headerSubtitle}>
          台灯下的秘密信纸 · 不会同步给伴侣
        </Text>
      </View>

      <GlassCard variant="secondary" style={styles.drawerNotice}>
        <View style={styles.drawerNoticeIcon}>
          <Ionicons name="lock-closed" size={14} color={themeColors.amberAccentText} />
        </View>
        <Text style={styles.drawerNoticeText}>
          仅你个人可见 · 共有 {entries.length} 页私密存档
        </Text>
      </GlassCard>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={themeColors.amber} />
          <Text style={styles.loadingText}>正在轻轻拉开书桌抽屉…</Text>
        </View>
      ) : loadError ? (
        <GlassCard variant="secondary" style={styles.errorBox}>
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
          <PrimaryButton
            label="铺开第一页信纸"
            icon="pencil-outline"
            onPress={openNewDiary}
          />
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
              <GlassCard variant="secondary" style={styles.card}>
                <View style={styles.cardHeader}>
                  <View style={styles.dateBadge}>
                    <Ionicons name="calendar-outline" size={12} color={themeColors.amberAccentText} />
                    <Text style={styles.dateText}>{entry.entry_date}</Text>
                  </View>
                  {entry.mood ? (
                    <View style={styles.moodBadge}>
                      <Text style={styles.moodText}>{entry.mood}</Text>
                    </View>
                  ) : null}
                  <View style={styles.spacer} />
                  <Ionicons name="chevron-forward" size={16} color={themeColors.inkSoft} />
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

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
    },
    headerBlock: {
      gap: 2,
    },
    headerSubtitle: {
      color: colors.inkSoft,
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
      backgroundColor: colors.amber,
      borderRadius: radius.medium,
      paddingHorizontal: spacing.x3,
      minWidth: 84,
      minHeight: 36,
      marginBottom: 4,
    },
    writeBtnText: {
      color: colors.amberOn,
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '700',
    },
    drawerNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x2,
      paddingHorizontal: spacing.x3,
      paddingVertical: spacing.x2,
    },
    drawerNoticeIcon: {
      width: 26,
      height: 26,
      borderRadius: 8,
      backgroundColor: colors.amberSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    drawerNoticeText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
    },
    centerBox: {
      minHeight: 240,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x3,
    },
    loadingText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 13,
    },
    errorBox: {
      padding: spacing.x5,
      alignItems: 'center',
      gap: spacing.x3,
    },
    errorTitle: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 14,
      textAlign: 'center',
    },
    emptyWrap: {
      gap: spacing.x4,
      paddingTop: spacing.x3,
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
      backgroundColor: colors.surfaceRaised,
      paddingHorizontal: spacing.x2,
      paddingVertical: 4,
    },
    dateText: {
      color: colors.ink,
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
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 11,
      fontWeight: '600',
    },
    spacer: {
      flex: 1,
    },
    entryTitle: {
      color: colors.ink,
      fontFamily: fonts.display,
      ...typeScale.subtitle,
    },
    paperSnippet: {
      borderRadius: radius.medium,
      backgroundColor: colors.diaryPaper,
      borderWidth: 1,
      borderColor: colors.diaryPaperEdge,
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
      backgroundColor: 'rgba(182, 88, 72, 0.28)',
    },
    paperSnippetText: {
      color: colors.diaryInk,
      fontFamily: fonts.handwriting,
      fontSize: 18,
      lineHeight: 26,
    },
    pressed: {
      opacity: 0.8,
      transform: [{ scale: 0.99 }],
    },
  });
