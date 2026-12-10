import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import {
  PageHeader,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { useDoll } from '@/doll/DollProvider';
import { fonts, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

/**
 * doll-light-v5 票06：连接玩偶占位页。
 * 蓝牙配对尚未支持——手动绑定/解绑只是占位期联调开关，存后端并
 * 立即影响对方失联判定（transport/WS 回填），不冒充已连硬件。
 * 访客只提示登录后绑定，零后端请求；未配对 403 降级时绑定暂存
 * 本机，配对恢复后 transport 回推后端。
 */
export default function DollConnectScreen() {
  const { colors: themeColors, theme } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  const { user, guestMode = false } = useAuth();
  const { snapshot, setBinding, refresh } = useDoll();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const isGuest = guestMode || !user;
  const { bound, deviceLabel, degraded } = snapshot;

  useEffect(() => {
    // 进页回填最新绑定状态；访客不发后端请求。
    if (!isGuest) void refresh();
    // refresh 随 transport 稳定，仅进页/访客态变化时拉取。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuest]);

  async function handleToggleBinding() {
    if (busy || isGuest) return;
    const nextBound = !bound;
    setBusy(true);
    setFeedback(null);
    try {
      await setBinding(nextBound);
      setFeedback(
        degraded
          ? nextBound
            ? '已在本机暂存绑定，配对后会自动同步'
            : '已在本机暂存解绑，配对后会自动同步'
          : nextBound
            ? '已绑定，对方现在能看到你的灯语状态'
            : '已解绑，对方将显示失联',
      );
    } catch {
      setFeedback('操作失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  }

  const statusText = isGuest ? '登录后绑定' : bound ? '已绑定' : '未绑定';
  const statusBody = isGuest
    ? '登录后即可绑定玩偶，访客模式下不会连接后端'
    : bound
      ? deviceLabel
        ? `${deviceLabel} · 占位期手动绑定`
        : '占位期手动绑定 · 暂无设备名称'
      : '绑定后对方才能看到你的灯语状态，未绑定时对方显示失联';

  return (
    <Screen silkBackdrop style={styles.screen}>
      <PageHeader
        title="连接玩偶"
        subtitle="蓝牙配对即将支持 · 先手动绑定同步状态"
      />

      <GlassCard variant="secondary" level={2}>
        {/* GlassSurface 的 style 落在外层，padding/row 必须在内层容器。 */}
        <View style={styles.statusRow}>
          <View style={styles.statusIcon}>
            <Ionicons
              name="bluetooth-outline"
              size={22}
              color={theme.text.accent}
            />
          </View>
          <View style={styles.statusCopy}>
            <View style={styles.statusTitleRow}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor:
                      bound && !isGuest
                        ? theme.dollLights.home
                        : theme.dollLights.lost,
                  },
                ]}
              />
              <Text style={styles.statusTitle}>{statusText}</Text>
            </View>
            <Text style={styles.statusBody}>{statusBody}</Text>
          </View>
        </View>
      </GlassCard>

      <GlassCard variant="secondary" level={1}>
        <View style={styles.note}>
          <Text style={styles.noteTitle}>蓝牙配对即将支持</Text>
          <Text style={styles.noteBody}>
            真实玩偶的蓝牙配对还在路上。现在的手动绑定只是占位期的联调开关，
            不代表已通过蓝牙连接玩偶硬件；绑定状态会存到后端，
            对方首页的灯语胶囊会立刻按绑定与否显示你的状态或失联。
          </Text>
          {!isGuest && degraded ? (
            <Text style={styles.degradedBody}>
              你尚未与伴侣配对：绑定状态暂存本机，配对后会自动同步到后端，
              对方届时才能看到你的灯语状态。
            </Text>
          ) : null}
        </View>
      </GlassCard>

      {feedback ? (
        <Text accessibilityLiveRegion="polite" style={styles.feedback}>
          {feedback}
        </Text>
      ) : null}

      {isGuest ? (
        <PrimaryButton
          label="去登录"
          icon="log-in-outline"
          onPress={() => router.push('/login' as Href)}
        />
      ) : bound ? (
        <SecondaryButton
          label={busy ? '正在解绑…' : '手动解绑'}
          icon="unlink-outline"
          disabled={busy}
          onPress={() => void handleToggleBinding()}
        />
      ) : (
        <PrimaryButton
          label={busy ? '正在绑定…' : '手动绑定'}
          icon="link-outline"
          disabled={busy}
          onPress={() => void handleToggleBinding()}
        />
      )}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
    screen: {
      gap: spacing.x3,
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
      padding: spacing.x3,
    },
    statusIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      backgroundColor: theme.surface.nested,
      alignItems: 'center',
      justifyContent: 'center',
    },
    statusCopy: {
      flex: 1,
      gap: 2,
    },
    statusTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x2,
    },
    statusDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    statusTitle: {
      color: colors.ink,
      fontFamily: fonts.display,
      fontSize: 18,
      lineHeight: 24,
      fontWeight: '600',
    },
    statusBody: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 18,
    },
    note: {
      gap: spacing.x2,
      padding: spacing.x3,
    },
    noteTitle: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 14,
      lineHeight: 19,
      fontWeight: '600',
    },
    noteBody: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 19,
    },
    degradedBody: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 19,
    },
    feedback: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 18,
      paddingHorizontal: spacing.x1,
    },
  });
