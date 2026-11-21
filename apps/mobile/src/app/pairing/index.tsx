import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCouple } from '@/couples/CoupleContext';
import { pairingErrorMessage } from '@/couples/errors';
import {
  PrimaryButton,
  Screen,
  SecondaryButton,
  SectionTitle,
  sharedStyles,
} from '@/components/AppChrome';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

export default function PairingScreen() {
  const insets = useSafeAreaInsets();
  const {
    status,
    invitation,
    error: coupleError,
    refresh,
    createInvitation,
    redeemInvitation,
  } = useCouple();
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [redeeming, setRedeeming] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!invitation) return;
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [invitation]);

  if (status === 'paired') return <Redirect href="/" />;

  if (status === 'loading') {
    return (
      <Screen scroll={false} style={styles.centered}>
        <ActivityIndicator color={colors.lavenderDark} />
        <Text style={styles.loadingText}>正在确认你们的连接状态…</Text>
      </Screen>
    );
  }

  if (status === 'error') {
    return (
      <Screen scroll={false} style={styles.centered}>
        <View style={styles.emptyIcon}>
          <Ionicons name="cloud-offline-outline" size={28} color={colors.lavenderDark} />
        </View>
        <Text style={styles.centerTitle}>暂时无法确认配对状态</Text>
        <Text style={styles.centerBody}>{coupleError}</Text>
        <SecondaryButton label="重新检查" icon="refresh-outline" onPress={refresh} />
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
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <View style={styles.intro}>
        <LinearGradient colors={['#8796F2', '#686FD4']} style={styles.brandMark}>
          <Ionicons name="heart" size={20} color={colors.white} />
        </LinearGradient>
        <Text style={styles.title}>先连接彼此</Text>
        <Text style={styles.subtitle}>
          邀请伴侣加入，或输入对方分享的六位邀请码。连接完成后，你们会一起进入 TimeMate。
        </Text>
      </View>

      <View style={styles.card}>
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
      </View>

      <View style={styles.card}>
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
          placeholderTextColor="#AAA6BC"
          style={[sharedStyles.input, styles.codeInput]}
          value={code}
        />
        <PrimaryButton
          compact
          disabled={redeeming || code.length !== 6}
          icon="link-outline"
          label={redeeming ? '正在连接…' : '确认配对'}
          onPress={() => void handleRedeem()}
        />
      </View>

      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : null}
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

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x3,
    paddingTop: spacing.x2,
  },
  intro: {
    gap: spacing.x2,
    alignItems: 'flex-start',
  },
  brandMark: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-5deg' }],
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
    maxWidth: 350,
  },
  card: {
    gap: spacing.x2,
    borderRadius: radius.large,
    padding: spacing.x4,
    backgroundColor: 'rgba(255,255,255,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.9)',
  },
  cardBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  inviteHint: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  codeBox: {
    minHeight: 92,
    borderRadius: 22,
    backgroundColor: colors.lavenderPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codeText: {
    color: colors.lavenderDark,
    fontFamily: fonts.display,
    fontSize: 36,
    lineHeight: 44,
    fontWeight: '800',
    letterSpacing: 5,
  },
  expiry: {
    color: colors.inkSoft,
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
    color: colors.lavenderDark,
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
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lavenderPale,
  },
  centerTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
    textAlign: 'center',
  },
  centerBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    textAlign: 'center',
  },
});
