import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import {
  ConfirmDialog,
  Screen,
  SectionTitle,
} from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { UserAvatar } from '@/components/UserAvatar';
import { useCouple } from '@/couples/CoupleContext';
import { useDoll } from '@/doll/DollProvider';
import { fonts, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import type { TimeMateTheme } from '@/theme/themeTokens';

export default function ProfileScreen() {
  const { isDark, colors: themeColors, theme, toggleMode } = useTheme();
  const styles = useMemo(
    () => createStyles(themeColors, theme),
    [themeColors, theme],
  );
  const { user, logout, guestMode = false } = useAuth();
  const { couple, unlinkCouple } = useCouple();
  const { snapshot: dollSnapshot } = useDoll();
  const [dollGuestHint, setDollGuestHint] = useState(false);
  const isGuest = guestMode || !user;
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [unlinking, setUnlinking] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const userName =
    user?.nickname || user?.email.split('@')[0] || '你';
  const partnerName = couple?.partner.nickname ?? '伴侣';

  async function handleConfirmUnlink() {
    if (unlinking) return;
    setConfirmUnlink(false);
    setUnlinking(true);
    setStatusMessage(null);
    try {
      await unlinkCouple?.();
      setStatusMessage('已解除伴侣绑定，可随时在“我的”中重新配对');
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : '解除绑定失败，请稍后再试',
      );
    } finally {
      setUnlinking(false);
    }
  }

  return (
    <Screen scroll={false} bottomInset={false} silkBackdrop style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>我的</Text>
      </View>
      <Pressable
        accessibilityLabel="编辑个人资料"
        accessibilityRole="button"
        onPress={() => router.push((user ? '/profile/edit' : '/login') as Href)}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <GlassCard variant="secondary" level={2}>
          {/* L2 卡的 padding/横向布局必须落在内层容器上：GlassSurface 把
              style 作用于外层渐变边框，padding 会顶出渐变框、row 布局会失效。 */}
          <View style={styles.profile}>
            <UserAvatar
              avatarKey={user?.avatar_key}
              avatarUrl={user?.avatar_url}
              size={58}
            />
            <View style={styles.profileCopy}>
              <Text style={styles.name}>{userName}</Text>
              {user?.email ? (
                <Text style={styles.account}>{user.email}</Text>
              ) : null}
              <Text style={styles.partner}>
                {couple
                  ? `已和 ${partnerName} 完成连接`
                  : guestMode || !user
                    ? '当前为访客体验模式'
                    : '暂未与伴侣连接'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={themeColors.inkSoft} />
          </View>
        </GlassCard>
      </Pressable>

      {isGuest ? (
        <Text style={styles.guestNote}>
          访客本地体验的数据不会保存，注册后也不会迁移。
        </Text>
      ) : null}

      {couple ? (
        <Pressable
          accessibilityLabel="解除伴侣绑定"
          accessibilityRole="button"
          disabled={unlinking}
          onPress={() => setConfirmUnlink(true)}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <GlassCard variant="secondary" level={1} style={styles.relationRow}>
            <View style={styles.relationIcon}>
              <Ionicons name="unlink-outline" size={18} color={theme.text.accent} />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>解除伴侣绑定</Text>
              <Text style={styles.settingBody}>
                解除与 {partnerName} 的当前连接，可随时重新配对
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={themeColors.inkSoft} />
          </GlassCard>
        </Pressable>
      ) : (
        <Pressable
          accessibilityLabel={user ? '去配对伴侣' : '去登录配对'}
          accessibilityRole="button"
          onPress={() =>
            router.push((user ? '/pairing?from=profile' : '/login') as Href)
          }
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <GlassCard variant="secondary" level={1} style={styles.relationRow}>
            <View style={styles.relationIcon}>
              <Ionicons name="link-outline" size={18} color={theme.text.accent} />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>
                {user ? '去配对伴侣' : '去登录并配对'}
              </Text>
              <Text style={styles.settingBody}>
                {user
                  ? '创建或输入六位邀请码，连接你的伴侣'
                  : '登录后即可邀请伴侣或输入六位邀请码'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={themeColors.inkSoft} />
          </GlassCard>
        </Pressable>
      )}

      {statusMessage ? (
        <Text accessibilityLiveRegion="polite" style={styles.statusMessage}>
          {statusMessage}
        </Text>
      ) : null}

      <View style={styles.quote}>
        <Ionicons name="heart-outline" size={18} color={theme.semantic.sealGlow} />
        <Text style={styles.quoteText}>“能好好表达，也能安心沉默。”</Text>
      </View>

      <View style={styles.section}>
        <SectionTitle title="产品设置" />
        <Pressable
          accessibilityLabel="切换外观主题"
          accessibilityRole="button"
          onPress={toggleMode}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <GlassCard variant="secondary" level={1} style={styles.settingCard}>
            <View style={styles.settingIcon}>
              <Ionicons
                name={isDark ? 'moon-outline' : 'sunny-outline'}
                size={18}
                color={theme.text.accent}
              />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>
                外观主题 · {isDark ? '深夜暖灯' : '晨光暖白'}
              </Text>
              <Text style={styles.settingBody}>
                轻点切换深浅模式与暖琥珀微光
              </Text>
            </View>
            <Ionicons name="swap-horizontal" size={18} color={themeColors.amberAccentText} />
          </GlassCard>
        </Pressable>
        <Pressable
          accessibilityLabel="麦麦守护与偏好"
          accessibilityRole="button"
          onPress={() =>
            router.push((user ? '/profile/mamai-settings' : '/login') as Href)
          }
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <GlassCard variant="secondary" level={1} style={styles.settingCard}>
            <View style={styles.settingIcon}>
              <Ionicons
                name="shield-checkmark-outline"
                size={18}
                color={theme.text.accent}
              />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>麦麦守护与偏好</Text>
              <Text style={styles.settingBody}>
                沟通守护开关、隐私边界与麦麦偏好
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={themeColors.inkSoft} />
          </GlassCard>
        </Pressable>
        <Pressable
          accessibilityLabel="账号与安全"
          accessibilityRole="button"
          onPress={() => router.push((user ? '/profile/account' : '/login') as Href)}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <GlassCard variant="secondary" level={1} style={styles.settingCard}>
            <View style={styles.settingIcon}>
              <Ionicons name="key-outline" size={18} color={theme.text.accent} />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>
                账号与安全{user && user.email_verified === false ? ' · 邮箱待验证' : ''}
              </Text>
              <Text style={styles.settingBody}>
                邮箱验证、修改密码与注销账号
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={themeColors.inkSoft} />
          </GlassCard>
        </Pressable>
        <Pressable
          accessibilityLabel="连接玩偶"
          accessibilityRole="button"
          onPress={() => {
            // 访客只提示登录后绑定：不进连接页、不发后端请求。
            if (isGuest) {
              setDollGuestHint(true);
              return;
            }
            router.push('/doll/connect' as Href);
          }}
          style={({ pressed }) => [pressed && styles.pressed]}
        >
          <GlassCard variant="secondary" level={1} style={styles.settingCard}>
            <View style={styles.settingIcon}>
              <Ionicons
                name="bluetooth-outline"
                size={18}
                color={theme.text.accent}
              />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>
                {isGuest
                  ? '连接玩偶 · 登录后绑定'
                  : `连接玩偶 · ${dollSnapshot.bound ? '已绑定' : '未绑定'}`}
              </Text>
              <Text style={styles.settingBody}>
                {isGuest
                  ? '登录后即可绑定玩偶，同步灯语状态'
                  : dollSnapshot.degraded
                    ? '尚未与伴侣配对，绑定状态暂存本机'
                    : dollSnapshot.bound
                      ? dollSnapshot.deviceLabel
                        ? `${dollSnapshot.deviceLabel} · 蓝牙配对即将支持`
                        : '已手动绑定 · 蓝牙配对即将支持'
                      : '绑定后对方才能看到你的灯语状态'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={themeColors.inkSoft} />
          </GlassCard>
        </Pressable>
        {dollGuestHint && isGuest ? (
          <Text accessibilityLiveRegion="polite" style={styles.statusMessage}>
            访客模式下不会连接后端，登录后就能绑定玩偶
          </Text>
        ) : null}
      </View>

      <View style={styles.logoutWrap}>
        {/* 极低干扰轮廓按钮：透明底 + border.subtle 细边 + 柔和文字。
            不用 AppChrome 的 SecondaryButton（共享组件，玻璃底 + 金边），
            避免与下方悬浮 TabBar 视觉打架。 */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={user ? '退出登录' : '登录 / 注册'}
          onPress={() => {
            if (user) {
              setConfirmLogout(true);
            } else {
              router.push('/login' as Href);
            }
          }}
          style={({ pressed }) => [styles.logoutButton, pressed && styles.pressed]}
        >
          <Ionicons name="log-out-outline" size={18} color={theme.text.secondary} />
          <Text style={styles.logoutButtonText}>
            {user ? '退出登录' : '登录 / 注册'}
          </Text>
        </Pressable>
      </View>

      <ConfirmDialog
        visible={confirmUnlink}
        title="解除伴侣绑定？"
        body={`解除后将断开与 ${partnerName} 的当前连接，你可以在“我的”页面随时重新配对。`}
        confirmLabel="确认解除"
        onCancel={() => setConfirmUnlink(false)}
        onConfirm={() => void handleConfirmUnlink()}
      />

      <ConfirmDialog
        visible={confirmLogout}
        title="退出登录？"
        body="退出后需要重新登录账号，你的聊天与私密日记记录仍会保留。"
        confirmLabel="确认退出"
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          void (async () => {
            await logout();
            router.replace('/profile' as Href);
          })();
        }}
      />
    </Screen>
  );
}

const createStyles = (colors: ThemeColors, theme: TimeMateTheme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      gap: spacing.x3,
      paddingBottom: 96,
    },
    header: {
      paddingTop: spacing.x1,
    },
    title: {
      color: colors.ink,
      fontFamily: fonts.display,
      ...typeScale.display,
    },
    // 顶部个人卡的内层容器：row 布局 + padding 落在这里（见卡片处注释）。
    // 注意：这里不能写 flex:1——父级是 GlassSurface 内层自适应高度的
    // column 容器，Yoga 下 flexBasis:0 会把卡片压塌成一条缝（真机约
    // 30dp，头像裁一半；Web 用 CSS 不塌所以预览看不出）。横向撑满
    // 由文字列 profileCopy 的 flex:1 负责，容器本身靠内容定高。
    profile: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
      padding: spacing.x3,
    },
    profileCopy: {
      flex: 1,
      gap: 2,
    },
    name: {
      color: colors.ink,
      fontFamily: fonts.display,
      ...typeScale.title,
    },
    partner: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      ...typeScale.small,
    },
    account: {
      color: theme.text.accent,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 17,
      fontWeight: '600',
    },
    relationRow: {
      minHeight: 52,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
      paddingHorizontal: spacing.x3,
      paddingVertical: spacing.x2,
    },
    relationIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: theme.surface.nested,
      alignItems: 'center',
      justifyContent: 'center',
    },
    guestNote: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 17,
      paddingHorizontal: spacing.x1,
    },
    statusMessage: {
      color: colors.amberAccentText,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 17,
      paddingHorizontal: spacing.x1,
    },
    quote: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x2,
      paddingHorizontal: spacing.x3,
    },
    quoteText: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 13,
      lineHeight: 19,
    },
    section: {
      gap: spacing.x2,
    },
    settingCard: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.x3,
      paddingHorizontal: spacing.x3,
      paddingVertical: spacing.x2,
    },
    settingIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: theme.surface.nested,
      alignItems: 'center',
      justifyContent: 'center',
    },
    logoutWrap: {
      marginTop: 'auto',
    },
    logoutButton: {
      minHeight: 50,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: theme.border.subtle,
      backgroundColor: 'transparent',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x2,
      paddingHorizontal: spacing.x4,
    },
    logoutButtonText: {
      color: theme.text.secondary,
      fontFamily: fonts.body,
      fontSize: 15,
      lineHeight: 22,
      fontWeight: '600',
    },
    settingCopy: {
      flex: 1,
      gap: 1,
    },
    settingTitle: {
      color: colors.ink,
      fontFamily: fonts.body,
      fontSize: 14,
      lineHeight: 19,
      fontWeight: '600',
    },
    settingBody: {
      color: colors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
      lineHeight: 16,
    },
    pressed: {
      opacity: 0.78,
    },
  });
