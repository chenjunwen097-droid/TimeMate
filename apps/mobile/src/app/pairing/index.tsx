import { Ionicons } from '@expo/vector-icons';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useOptionalAuth } from '@/auth/AuthContext';
import { useCouple } from '@/couples/CoupleContext';
import { pairingErrorMessage } from '@/couples/errors';
import {
  ConfirmDialog,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SectionTitle,
  useSharedStyles,
} from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { TimeMateBrandMark } from '@/components/TimeMateBrandMark';
import { fonts, radius, spacing, ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export default function PairingScreen() {
  const insets = useSafeAreaInsets();
  const { colors: themeColors } = useTheme();
  const themedSharedStyles = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const params = useLocalSearchParams<{ from?: string }>();
  const auth = useOptionalAuth();
  const {
    status,
    invitation,
    skippedPairing,
    error: coupleError,
    refresh,
    createInvitation,
    redeemInvitation,
    skipPairing,
  } = useCouple();
  const isFromInApp = params.from === 'profile' || Boolean(skippedPairing);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [confirmBackVisible, setConfirmBackVisible] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  function handleBackToProfile() {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
    }
  }

  useEffect(() => {
    if (!invitation) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [invitation]);

  if (status === 'paired') return <Redirect href="/" />;

  if (status === 'loading') {
    return (
      <Screen scroll={false} silkBackdrop style={styles.centered}>
        <ActivityIndicator color={themeColors.amberAccentText} />
        <Text style={styles.loadingText}>正在确认你们的连接状态…</Text>
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen scroll={false} silkBackdrop style={styles.centered}>
        <View style={styles.emptyIcon}>
          <Ionicons name="cloud-offline-outline" size={28} color={themeColors.amberAccentText} />
        </View>
        <Text style={styles.centerTitle}>暂时无法确认配对状态</Text>
        <Text style={styles.centerBody}>{coupleError}</Text>
        <SecondaryButton label="重新检查" icon="refresh-outline" onPress={refresh} />
        {isFromInApp ? (
          <SecondaryButton
            label="返回"
            icon="chevron-back-outline"
            onPress={handleBackToProfile}
          />
        ) : (
          <SecondaryButton
            label="暂不配对，先进入 App"
            icon="compass-outline"
            onPress={() => {
              skipPairing?.();
              router.replace('/');
            }}
          />
        )}
      </Screen>
    );
  }

  const invitationExpired =
    invitation !== null && new Date(invitation.expires_at).getTime() <= now;
  const activeInvitation = invitation && !invitationExpired ? invitation : null;

  async function handleCreateInvitation() {
    if (creating) return;
    setCreating(true);
    setMessage(null);
    try {
      const created = await createInvitation();
      setNow(Date.now());
      setMessage(`邀请码 ${created.code} 已创建`);
    } catch (creationError) {
      setMessage(pairingErrorMessage(creationError));
    } finally {
      setCreating(false);
    }
  }

  async function handleRedeem() {
    if (redeeming || code.length !== 6) return;
    setRedeeming(true);
    setMessage(null);
    try {
      await redeemInvitation(code);
    } catch (redemptionError) {
      setMessage(pairingErrorMessage(redemptionError));
    } finally {
      setRedeeming(false);
    }
  }

  async function shareInvitation() {
    if (!activeInvitation) return;
    await Share.share({
      message: `我在 TimeMate 等你。邀请码：${activeInvitation.code}，24 小时内有效。`,
    });
  }

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <View style={styles.topBar}>
        {isFromInApp ? (
          <Pressable
            accessibilityLabel="返回"
            accessibilityRole="button"
            hitSlop={8}
            onPress={handleBackToProfile}
            style={({ pressed }) => [styles.backIconButton, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={themeColors.ink} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityLabel="返回登录页"
            accessibilityRole="button"
            onPress={() => setConfirmBackVisible(true)}
            style={({ pressed }) => [styles.backRow, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={16} color={themeColors.amberAccentText} />
            <Text style={styles.backText}>返回登录页</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.intro}>
        <TimeMateBrandMark size={40} />
        <Text style={styles.title}>先连接彼此</Text>
        <Text style={styles.subtitle}>
          {isFromInApp
            ? '邀请伴侣加入，或输入对方分享的六位邀请码。'
            : '邀请伴侣加入，或输入对方分享的六位邀请码，也可以先跳过进入体验。'}
        </Text>
      </View>

      <GlassCard variant="secondary" style={styles.card}>
        <SectionTitle title="邀请伴侣" hint="单次有效 · 24 小时" />
        {activeInvitation ? (
          <>
            <Text style={styles.inviteHint}>把下面这组数字发给对方</Text>
            <View accessibilityLabel={`邀请码 ${activeInvitation.code}`} style={styles.codeBox}>
              <Text style={styles.codeText}>
                {activeInvitation.code.slice(0, 3)} {activeInvitation.code.slice(3)}
              </Text>
            </View>
            <Text style={styles.expiry}>
              24 小时内有效 · 截止 {formatExpiry(activeInvitation.expires_at)}
            </Text>
            <SecondaryButton
              label="分享邀请码"
              icon="share-social-outline"
              onPress={() => void shareInvitation()}
            />
          </>
        ) : (
          <>
            <Text style={styles.cardBody}>
              {invitationExpired
                ? '上一组邀请码已经过期，重新生成一组新的即可。'
                : '创建后只显示六位数字，请只分享给你想连接的人。'}
            </Text>
            <PrimaryButton
              compact
              disabled={creating}
              icon="person-add-outline"
              label={
                creating
                  ? '正在生成…'
                  : invitationExpired
                    ? '重新生成邀请'
                    : '创建邀请'
              }
              onPress={() => void handleCreateInvitation()}
            />
          </>
        )}
      </GlassCard>

      <GlassCard variant="secondary" style={styles.card}>
        <SectionTitle title="输入邀请码" hint="六位数字" />
        <Text style={styles.cardBody}>输入伴侣发来的邀请码，确认后立即完成配对。</Text>
        <TextInput
          accessibilityLabel="邀请码"
          keyboardType="number-pad"
          maxLength={6}
          onChangeText={(value) => {
            setCode(value.replace(/\D/g, '').slice(0, 6));
            setMessage(null);
          }}
          placeholder="000000"
          placeholderTextColor={themeColors.inkSoft}
          style={[themedSharedStyles.input, styles.codeInput]}
          value={code}
        />
        <PrimaryButton
          compact
          disabled={redeeming || code.length !== 6}
          icon="link-outline"
          label={redeeming ? '正在连接…' : '确认配对'}
          onPress={() => void handleRedeem()}
        />
      </GlassCard>

      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : null}

      {!isFromInApp ? (
        <SecondaryButton
          label="暂不配对，先进入 App"
          icon="compass-outline"
          onPress={() => {
            skipPairing?.();
            router.replace('/');
          }}
        />
      ) : null}

      <ConfirmDialog
        visible={!isFromInApp && confirmBackVisible}
        title="返回登录页？"
        body="将退出当前账号并返回登录页，你可以随时重新登录。"
        confirmLabel="返回登录页"
        onCancel={() => setConfirmBackVisible(false)}
        onConfirm={() => {
          setConfirmBackVisible(false);
          void (async () => {
            await auth?.logout();
            router.replace('/login');
          })();
        }}
      />
    </Screen>
  );
}

function formatExpiry(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
  screen: {
    gap: spacing.x3,
    paddingTop: spacing.x2,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
    paddingVertical: 4,
  },
  backText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  intro: {
    gap: spacing.x2,
    alignItems: 'flex-start',
  },
  title: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
  },
  subtitle: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    maxWidth: 350,
  },
  card: {
    gap: spacing.x2,
    padding: spacing.x4,
  },
  cardBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  inviteHint: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  codeBox: {
    minHeight: 84,
    borderRadius: 22,
    backgroundColor: themeColors.amberSoft,
    borderWidth: 1,
    borderColor: 'rgba(245, 198, 128, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.display,
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: 5,
  },
  expiry: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
  codeInput: {
    textAlign: 'center',
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: 8,
    fontWeight: '700',
  },
  message: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: spacing.x4,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
    paddingVertical: spacing.x8,
  },
  loadingText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeColors.amberSoft,
  },
  centerTitle: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  centerBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    textAlign: 'center',
  },
  });
}
