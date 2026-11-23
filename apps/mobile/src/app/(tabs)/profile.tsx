import { Ionicons } from '@expo/vector-icons';
import { router, type Href } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAuth } from '@/auth/AuthContext';
import { Screen, SecondaryButton, SectionTitle } from '@/components/AppChrome';
import { UserAvatar } from '@/components/UserAvatar';
import { useCouple } from '@/couples/CoupleContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

const settings = [
  ['shield-checkmark-outline', '隐私与数据', '私人记录默认仅自己可见'],
  ['notifications-outline', '通知偏好', '不发送催促或逾期提醒'],
  ['language-outline', '语言', '简体中文'],
];

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const { couple } = useCouple();
  const userName =
    user?.nickname || user?.email.split('@')[0] || '你';
  const partnerName = couple?.partner.nickname ?? '等待伴侣';

  return (
    <Screen scroll={false} bottomInset={false} style={styles.screen}>
      <View style={styles.header}>
        <Text style={styles.title}>我的</Text>
      </View>
      <Pressable
        accessibilityLabel="编辑个人资料"
        accessibilityRole="button"
        onPress={() => router.push('/profile/edit' as Href)}
        style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
      >
        <UserAvatar
          avatarKey={user?.avatar_key}
          avatarUrl={user?.avatar_url}
          size={62}
        />
        <View style={styles.profileCopy}>
          <Text style={styles.name}>{userName}</Text>
          <Text style={styles.account}>{user?.email}</Text>
          <Text style={styles.partner}>已和 {partnerName} 完成连接</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.inkSoft} />
      </Pressable>

      <View style={styles.quote}>
        <Ionicons name="heart-outline" size={20} color={colors.rose} />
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
              size={19}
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
              <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={19} color={colors.lavenderDark} />
            </View>
            <View style={styles.settingCopy}>
              <Text style={styles.settingTitle}>{title}</Text>
              <Text style={styles.settingBody}>{body}</Text>
            </View>
          </View>
        ))}
      </View>

      <SecondaryButton
        label="退出登录"
        icon="log-out-outline"
        onPress={() => void logout()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x3,
    paddingBottom: 96,
  },
  header: {
    paddingTop: spacing.x2,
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
    padding: spacing.x4,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.warmBorder,
  },
  profileCopy: {
    flex: 1,
    gap: spacing.x1,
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
  quote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
    paddingHorizontal: spacing.x4,
  },
  quoteText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 21,
  },
  section: {
    gap: spacing.x1,
  },
  settingRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  settingIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingCopy: {
    flex: 1,
    gap: 2,
  },
  settingTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  settingBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 17,
  },
  pressed: {
    opacity: 0.78,
  },
});
