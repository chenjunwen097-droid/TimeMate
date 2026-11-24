import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import {
  ConfirmDialog,
  Screen,
  SecondaryButton,
  SectionTitle,
} from '@/components/AppChrome';
import { UserAvatar } from '@/components/UserAvatar';
import { useCouple } from '@/couples/CoupleContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

const settings = [
  ['shield-checkmark-outline', '隐私与数据', '私人记录默认仅自己可见'],
  ['notifications-outline', '通知偏好', '不发送催促或逾期提醒'],
  ['language-outline', '语言', '简体中文'],
];

export default function ProfileScreen() {
  const { user, logout, guestMode = false } = useAuth();
  const { couple, unlinkCouple } = useCouple();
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
    <Screen scroll={false} bottomInset={false} style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>我的</Text>
      </View>
      <Pressable
        accessibilityLabel="编辑个人资料"
        accessibilityRole="button"
        onPress={() => router.push((user ? '/profile/edit' : '/login') as Href)}
        style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
      >
        <UserAvatar
          avatarKey={user?.avatar_key}
          avatarUrl={user?.avatar_url}
          size={58}
        />
        <View style={styles.profileCopy}>
          <Text style={styles.name}>{userName}</Text>
          {user?.email ? <Text style={styles.account}>{user.email}</Text> : null}
          <Text style={styles.partner}>
            {couple
              ? `已和 ${partnerName} 完成连接`
              : guestMode || !user
                ? '当前为访客体验模式'
                : '暂未与伴侣连接'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.inkSoft} />
      </Pressable>

      {couple ? (
        <Pressable
          accessibilityLabel="解除伴侣绑定"
          accessibilityRole="button"
          disabled={unlinking}
          onPress={() => setConfirmUnlink(true)}
          style={({ pressed }) => [styles.relationRow, pressed && styles.pressed]}
        >
          <View style={styles.relationIcon}>
            <Ionicons name="unlink-outline" size={18} color={colors.amberBright} />
          </View>
          <View style={styles.settingCopy}>
            <Text style={styles.settingTitle}>解除伴侣绑定</Text>
            <Text style={styles.settingBody}>
              解除与 {partnerName} 的当前连接，可随时重新配对
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
        </Pressable>
      ) : (
        <Pressable
          accessibilityLabel={user ? '去配对伴侣' : '去登录配对'}
          accessibilityRole="button"
          onPress={() =>
            router.push((user ? '/pairing?from=profile' : '/login') as Href)
          }
          style={({ pressed }) => [styles.relationRow, pressed && styles.pressed]}
        >
          <View style={styles.relationIcon}>
            <Ionicons name="link-outline" size={18} color={colors.amberBright} />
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
          <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
        </Pressable>
      )}

      {statusMessage ? (
        <Text accessibilityLiveRegion="polite" style={styles.statusMessage}>
          {statusMessage}
        </Text>
      ) : null}

      <View style={styles.quote}>
        <Ionicons name="heart-outline" size={18} color={colors.rose} />
        <Text style={styles.quoteText}>“能好好表达，也能安心沉默。”</Text>
      </View>

      <View style={styles.section}>
        <SectionTitle title="产品设置" />
        <Pressable
          accessibilityLabel="麦麦守护与偏好"
          accessibilityRole="button"
          onPress={() => router.push('/profile/mamai-settings' as Href)}
          style={({ pressed }) => [styles.settingRow, pressed && styles.pressed]}
        >
          <View style={styles.settingIcon}>
            <Ionicons
              name="shield-checkmark-outline"
              size={18}
              color={colors.amberBright}
            />
          </View>
          <View style={styles.settingCopy}>
            <Text style={styles.settingTitle}>麦麦守护与偏好</Text>
            <Text style={styles.settingBody}>
              沟通守护开关、透明隐私边界与麦麦记住的偏好
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.inkSoft} />
        </Pressable>
        {settings.map(([icon, title, body]) => (
          <View key={title} style={styles.settingRow}>
            <View style={styles.settingIcon}>
              <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={18} color={colors.lavenderDark} />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>{title}</Text>
              <Text style={styles.settingBody}>{body}</Text>
            </View>
          </View>
        ))}
      </View>

      <SecondaryButton
        label={user ? '退出登录' : '返回登录页'}
        icon="log-out-outline"
        onPress={() => setConfirmLogout(true)}
      />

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
        title={user ? '退出登录？' : '返回登录页？'}
        body={
          user
            ? '退出后需要重新登录账号，你的聊天与私密日记记录仍会保留。'
            : '将离开当前体验模式并返回登录页。'
        }
        confirmLabel={user ? '确认退出' : '返回登录页'}
        onCancel={() => setConfirmLogout(false)}
        onConfirm={() => {
          setConfirmLogout(false);
          void (async () => {
            await logout();
            router.replace('/login');
          })();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x2,
    paddingBottom: 88,
  },
  header: {
    paddingTop: spacing.x1,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.display,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x3,
    borderRadius: 20,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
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
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  account: {
    color: colors.lavenderDark,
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
    borderRadius: 16,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
    borderTopColor: colors.glassHighlight,
  },
  relationIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.amberSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusMessage: {
    color: colors.amberBright,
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
    gap: 4,
  },
  settingRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  settingIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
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
