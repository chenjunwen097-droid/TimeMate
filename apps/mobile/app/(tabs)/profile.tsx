import { useCallback, useState } from 'react';
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import {
  getProfileAvatarLetter,
  getProfileDisplayName,
  shouldShowGuestDisclaimer,
} from '../../src/auth/authValidation';
import { ChevronRight } from 'lucide-react-native';
import { GlassSurface, Screen, SecondaryButton } from '../../src/components';
import { useTabBarLayout } from '../../src/components/useTabBarLayout';
import { AppIcon, AppIconTile, type AppIconName } from '../../src/components/AppIcon';
import { useAuth, useCouple } from '../../src/providers';
import { usePush } from '../../src/providers/PushProvider';
import { pushStatusLabel } from '../../src/push/pushRegistration';
import { getCooldownRemainingDays } from '../../src/state/pairing';
import { useTheme, useThemeTokens, type ThemeMode } from '../../src/theme';

const BLUSH = ['rgba(255,252,245,0.68)', 'rgba(254,242,237,0.62)', 'rgba(255,208,204,0.58)'] as const;

function maskedEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '•••';
  const prefix = email.slice(0, Math.min(4, at - 1));
  return `${prefix}•••${email.slice(at)}`;
}

function ProfileIcon({ name, mode }: { name: AppIconName; mode: ThemeMode }) {
  if (mode === 'dark') return <AppIconTile name={name} mode={mode} />;
  return (
    <LinearGradient colors={['#FFF0D7', '#FFE5BC']} style={pearl.tile}>
      <AppIcon name={name} mode={mode} size={23} color="#BE6910" strokeWidth={2} />
    </LinearGradient>
  );
}

export default function ProfileScreen() {
  const tokens = useThemeTokens();
  const { mode, toggleMode } = useTheme();
  const light = mode === 'light';
  const { scrollPadding } = useTabBarLayout(mode);
  const router = useRouter();
  const {
    user,
    tier,
    sessionUnreachable,
    requestAccess,
    refreshRelationship,
  } = useAuth();
  const { couple, unbindCooldown } = useCouple();
  const { pushStatus } = usePush();
  const [showPushDetails, setShowPushDetails] = useState(false);
  const pushFailed = light && pushStatus.kind === 'failed';
  const canOpenPushSettings = pushStatus.kind === 'failed' ||
    (pushStatus.kind === 'registered' && !pushStatus.permissionGranted);

  useFocusEffect(
    useCallback(() => {
      if (user || sessionUnreachable) {
        void refreshRelationship();
      }
    }, [user, sessionUnreachable, refreshRelationship]),
  );

  const isGuest = tier === 'guest';
  const showDisclaimer = shouldShowGuestDisclaimer(tier);
  const email = user && light ? maskedEmail(user.email) : user?.email;
  const displayName = light && user && !user.nickname.trim()
    ? email?.split('@')[0]
    : getProfileDisplayName(user);
  const avatarLetter = getProfileAvatarLetter(user);
  const settingRow = [styles.settingRow, { borderBottomColor: tokens.l1Border }, light && pearl.settingRow];
  const settingLabel = [styles.settingLabel, { color: tokens.textPrimary }, light && pearl.settingLabel];
  const settingValue = [styles.settingValue, { color: tokens.textAccent }, light && pearl.settingValue];

  const pairingStatusLabel =
    tier === 'guest'
      ? '访客体验'
      : tier === 'unpaired'
        ? '未配对'
        : unbindCooldown?.status === 'cooling_down'
          ? `冷静期剩 ${getCooldownRemainingDays(unbindCooldown)} 天`
          : '已配对';

  const handleProfileCardPress = () => {
    if (isGuest) {
      router.push('/(auth)/login' as never);
      return;
    }
    router.push('/profile/edit' as never);
  };

  const handlePairingPress = () => {
    if (isGuest) {
      requestAccess('pair_manage', '/pairing');
      return;
    }
    router.push('/pairing' as never);
  };

  const handleMaMaiSettingsPress = () => {
    const decision = requestAccess('mamai_preferences', '/profile/mamai-settings');
    if (decision.outcome === 'allow') {
      router.push('/profile/mamai-settings' as never);
    }
  };

  const handleAccountPress = () => {
    if (isGuest) {
      requestAccess('profile_edit', '/profile/account');
      return;
    }
    router.push('/profile/account' as never);
  };

  const handleDollConnectPress = () => {
    const decision = requestAccess('doll_connect', '/doll/connect');
    if (decision.outcome === 'allow' || decision.outcome === 'sandbox') {
      router.push('/doll/connect' as never);
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={[styles.scroll, light && pearl.scroll, { paddingBottom: scrollPadding }]} showsVerticalScrollIndicator={!light}>
        {/* 1. Profile Card (Surface L2) */}
        <Pressable accessibilityRole="button" onPress={handleProfileCardPress}>
          <GlassSurface
            level="L2"
            fillGradient={light ? BLUSH : undefined}
            contentStyle={[styles.profileCard, light && pearl.profileCard]}
          >
            <View style={[styles.avatarBadge, { backgroundColor: tokens.tabBarActiveBg }, light && pearl.avatar]}>
              {user?.avatarUrl ? (
                <Image source={{ uri: user.avatarUrl }} style={styles.avatarImage} />
              ) : user ? (
                <Text style={[styles.avatarLetter, { color: tokens.textAccent }]}>
                  {avatarLetter}
                </Text>
              ) : (
                <AppIcon name="smile" mode={mode} size={28} />
              )}
            </View>
            <View style={styles.profileInfo}>
              <Text numberOfLines={light ? 2 : undefined} style={[styles.nickname, light && pearl.nickname, { color: tokens.textPrimary }]}>
                {displayName}
              </Text>
              <Text numberOfLines={light && user ? 1 : undefined} style={[styles.email, light && pearl.email, { color: tokens.textSecondary }]}>
                {user ? email : '点击登录或注册账号'}
              </Text>
            </View>
            <View style={[styles.statusPill, { borderColor: tokens.l1Border }, light && pearl.statusPill]}>
              <Text style={[styles.statusPillText, light && pearl.statusText, { color: tokens.textAccent }]}>
                {pairingStatusLabel}
              </Text>
            </View>
          </GlassSurface>
        </Pressable>

        {/* 2. Guest-only disclaimer (strictly forbidden when signed in) */}
        {showDisclaimer ? (
          <GlassSurface level="L1" contentStyle={styles.disclaimerCard}>
            <Text style={[styles.disclaimerText, { color: tokens.textSecondary }]}>
              {sessionUnreachable
                ? '网络暂时不可用，登录凭据已保留；点击此处或回到前台后会自动重试。'
                : '访客本地体验的数据不会保存，注册后也不会迁移。'}
            </Text>
          </GlassSurface>
        ) : null}

        {/* 3. Partner bind / unbind card */}
        <Pressable accessibilityRole="button" onPress={handlePairingPress}>
          <GlassSurface
            level="L2"
            fillGradient={light ? BLUSH : undefined}
            contentStyle={[styles.bindCard, light && pearl.bindCard]}
          >
            <View style={[styles.bindRow, light && pearl.bindRow]}>
              <ProfileIcon name="link" mode={mode} />
              <View style={[styles.bindTextWrap, light && pearl.bindText]}>
                <Text style={[styles.bindTitle, light && pearl.bindTitle, { color: tokens.textPrimary }]}>
                  {couple
                    ? unbindCooldown?.status === 'cooling_down'
                      ? `解绑冷静期（剩 ${getCooldownRemainingDays(unbindCooldown)} 天）`
                      : `已与 ${couple.partnerNickname} 连结`
                    : '伴侣配对'}
                </Text>
                <Text style={[styles.bindSub, light && pearl.bindSub, { color: tokens.textSecondary }]}>
                  {couple
                    ? unbindCooldown?.status === 'cooling_down'
                      ? '点击管理解绑冷静期与撤回'
                      : '点击解除伴侣绑定（进入 30 天冷静期）'
                    : '输入或生成 6 位邀请码配对'}
                </Text>
              </View>
            </View>
            <Text style={[styles.chevron, light && pearl.pairingLink, { color: tokens.textAccent }]}>
              {couple
                ? unbindCooldown?.status === 'cooling_down'
                  ? '管理解绑冷静期'
                  : '解除伴侣绑定'
                : '输入 6 位邀请码配对'}
            </Text>
          </GlassSurface>
        </Pressable>

        {/* 4. Brand quote */}
        <View style={[styles.quoteRow, light && pearl.quoteRow]}>
          <AppIcon
            name="heart"
            mode={mode}
            size={17}
            color={mode === 'dark' ? '#E39AA0' : '#FF7A7C'}
          />
          <Text style={[styles.quote, light && pearl.quote, { color: tokens.textSecondary }]}>
            “能好好表达，也能安心沉默。”
          </Text>
        </View>

        {/* 5. Product Settings */}
        <Text accessibilityRole="header" style={[styles.sectionTitle, light && pearl.sectionTitle, { color: light ? tokens.textPrimary : tokens.textSecondary }]}>产品设置</Text>
        <GlassSurface level={light ? 'L2' : 'L1'} contentStyle={[styles.settingsList, light && pearl.settingsList]}>
          <Pressable accessibilityRole="button" onPress={toggleMode} style={settingRow}>
            <ProfileIcon name="moon" mode={mode} />
            <Text style={settingLabel}>外观主题切换</Text>
            <Text style={settingValue}>
              {mode === 'dark' ? '深夜暖灯' : '晨光'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={handleMaMaiSettingsPress}
            style={settingRow}
          >
            <ProfileIcon name="shield" mode={mode} />
            <Text style={settingLabel}>麦麦守护与偏好</Text>
            <ChevronRight size={16} color={tokens.textSecondary} strokeWidth={2} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={handleAccountPress}
            style={settingRow}
          >
            <ProfileIcon name="key" mode={mode} />
            <Text style={settingLabel}>账号与安全</Text>
            <ChevronRight size={16} color={tokens.textSecondary} strokeWidth={2} />
          </Pressable>

          <Pressable
            accessibilityRole={canOpenPushSettings ? 'button' : undefined}
            aria-expanded={pushFailed ? showPushDetails : undefined}
            accessibilityState={pushFailed ? { expanded: showPushDetails } : undefined}
            disabled={!canOpenPushSettings}
            onPress={() => {
              if (pushFailed) {
                setShowPushDetails((open) => !open);
              } else {
                void Linking.openSettings();
              }
            }}
            style={settingRow}
          >
            <ProfileIcon name="bell" mode={mode} />
            <Text style={settingLabel}>消息推送</Text>
            <Text style={[settingValue, pushFailed && { color: tokens.danger }]}>
              {pushFailed
                ? `注册失败 · ${showPushDetails ? '收起' : '查看详情'}`
                : pushStatusLabel(pushStatus)}
            </Text>
          </Pressable>
          {pushFailed && showPushDetails && (
            <View style={[pearl.pushDetails, { backgroundColor: tokens.dangerBg }]}>
              <Text style={[styles.disclaimerText, { color: tokens.danger }]}>
                {pushStatus.reason === 'unsupported-platform'
                  ? '当前平台不支持系统推送。'
                  : '消息推送未连接，应用会自动重试。'}
                {pushStatus.reason ? `（${pushStatus.reason}）` : ''}
              </Text>
              {Platform.OS !== 'web' && (
                <Pressable accessibilityRole="button" style={pearl.openSettings} onPress={() => void Linking.openSettings()}>
                  <Text style={{ color: tokens.textAccent }}>打开系统设置</Text>
                </Pressable>
              )}
            </View>
          )}

          <Pressable accessibilityRole="button" onPress={handleDollConnectPress} style={[styles.settingRowLast, light && pearl.settingRow]}>
            <ProfileIcon name="bluetooth" mode={mode} />
            <Text style={settingLabel}>连接玩偶</Text>
            <ChevronRight size={16} color={tokens.textSecondary} strokeWidth={2} />
          </Pressable>
        </GlassSurface>

        {/* 6. Guest sign-in button (signed-in sign-out lives in 账号与安全) */}
        {isGuest ? (
          <SecondaryButton
            label="登录 / 注册"
            onPress={() => router.push('/(auth)/login' as never)}
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    paddingHorizontal: 16,
    paddingTop: 20,
    gap: 12,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
  },
  avatarBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: { width: '100%', height: '100%', borderRadius: 999 },
  avatarLetter: { fontSize: 18, fontWeight: '700' },
  profileInfo: { flex: 1, gap: 3 },
  nickname: { fontSize: 17, fontWeight: '700' },
  email: { fontSize: 12 },
  statusPill: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusPillText: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  disclaimerCard: { paddingHorizontal: 16, paddingVertical: 12 },
  disclaimerText: { fontSize: 12, lineHeight: 18 },
  bindCard: {
    padding: 18,
    gap: 10,
  },
  bindRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  bindTextWrap: { flex: 1, gap: 4 },
  bindTitle: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  bindSub: { fontSize: 13, lineHeight: 20 },
  chevron: { fontSize: 13, fontWeight: '600', marginLeft: 58 },
  // Brand-quote heart stays pink (deliberate exception to the gold icons);
  // drawn as a AppIcon because the text glyph rendered thin and washed out.
  quoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  quote: {
    fontSize: 13,
  },
  sectionTitle: { fontSize: 14, lineHeight: 20, fontWeight: '600', marginLeft: 4 },
  settingsList: { paddingHorizontal: 16 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  settingRowLast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 60,
    paddingVertical: 12,
  },
  settingLabel: { flex: 1, fontSize: 15, fontWeight: '500' },
  settingValue: { fontSize: 13 },
});

const pearl = StyleSheet.create({
  scroll: { alignSelf: 'center', width: '100%', maxWidth: 634, paddingHorizontal: 17, gap: 14 },
  profileCard: { paddingHorizontal: 19, paddingVertical: 17, gap: 13 },
  avatar: { borderWidth: 1, borderColor: '#FFFBF5' },
  nickname: { fontSize: 16, lineHeight: 22 },
  email: { lineHeight: 18, fontWeight: '600' },
  statusPill: {
    backgroundColor: '#FFE8CA', borderColor: '#FFFDF8', borderRadius: 24,
    paddingVertical: 3, maxWidth: '40%',
    boxShadow: '0px 0px 1px 1px rgba(255,205,143,0.72)',
  },
  statusText: { fontSize: 11, textAlign: 'center' },
  bindCard: { paddingHorizontal: 19, paddingBottom: 13, gap: 11 },
  bindRow: { alignItems: 'flex-start', gap: 15 },
  bindText: { gap: 2 },
  bindTitle: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  bindSub: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  pairingLink: { marginLeft: 56, lineHeight: 20, fontWeight: '700' },
  quoteRow: { paddingVertical: 2 },
  quote: { flexShrink: 1, fontSize: 12.5, lineHeight: 20, fontWeight: '600' },
  sectionTitle: { fontSize: 12, lineHeight: 18, fontWeight: '700', marginLeft: 5 },
  settingsList: { paddingHorizontal: 18 },
  settingRow: { minHeight: 63, paddingVertical: 10, borderBottomColor: 'rgba(212,159,126,0.36)' },
  tile: { width: 41, height: 41, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  settingLabel: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  settingValue: { maxWidth: '54%', textAlign: 'right', lineHeight: 20, fontWeight: '600' },
  pushDetails: { padding: 12, borderRadius: 12 },
  openSettings: { minHeight: 44, justifyContent: 'center' },
});
