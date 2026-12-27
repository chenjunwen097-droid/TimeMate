import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Image, Modal, ScrollView, Share, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { CalendarClock, Link2, Unlink } from 'lucide-react-native';

import { useFocusEffect, useRouter } from 'expo-router';
import {
  authErrorMessage,
  BACKEND_NOT_CONFIGURED_MESSAGE,
  getConfiguredAuthClient,
  relationshipToCoupleInfo,
} from '../src/auth/authClient';
import { isValidInviteCode } from '../src/auth/authValidation';
import { captureSession } from '../src/auth/sessionGeneration';
import {
  BackButton,
  DangerButton,
  GlassSurface,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../src/components';
import { DialogActions, DialogFrame } from '../src/components/DialogFrame';
import { useAuth } from '../src/providers';
import { canBindNewPartner, getCooldownRemainingDays } from '../src/state/pairing';
import { useThemeMode, useThemeTokens } from '../src/theme';
import { pearl } from '../src/theme/pearl';

function PairingPanels({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  if (useThemeMode() === 'dark') {
    return <GlassSurface level="L2" contentStyle={styles.card}>{summary}{children}</GlassSurface>;
  }
  return (
    <>
      <GlassSurface fillGradient={pearl.blush} contentStyle={styles.lightCard}>{summary}</GlassSurface>
      <GlassSurface fillGradient={pearl.reading} contentStyle={styles.lightCard}>{children}</GlassSurface>
    </>
  );
}

function PairingHero({ title, paired }: { title: string; paired?: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const tokens = useThemeTokens();
  if (useThemeMode() === 'dark') {
    return <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>{title}</Text>;
  }
  return (
    <View style={[styles.heroRow, (width < 360 || fontScale > 1.2) && styles.heroStack]}>
      <View style={styles.heroText}>
        {paired && (
          <View style={styles.badge}>
            <Link2 size={15} color={tokens.textAccent} />
            <Text style={[styles.badgeText, { color: tokens.textAccent }]}>已配对</Text>
          </View>
        )}
        <Text style={pearl.sectionTitle}>{title}</Text>
        {!paired && <Text style={pearl.description}>生成邀请码，分享给 TA。</Text>}
      </View>
      <Image
        accessible={false}
        source={require('../assets/home/hero-scene-light.png')}
        resizeMode="contain"
        style={styles.pairArt}
      />
    </View>
  );
}

export default function PairingScreen() {
  const { user } = useAuth();
  return <PairingSession key={user?.id ?? 'guest'} />;
}

function PairingSession() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const hint = light ? pearl.description : [styles.hint, { color: tokens.textSecondary }];
  const backdrop = [styles.modalBackdrop, light && styles.lightBackdrop];
  const modalTitle = light ? pearl.sectionTitle : [styles.modalTitle, { color: tokens.textPrimary }];
  const router = useRouter();
  const { user, tier, couple, setCouple, refreshRelationship } = useAuth();

  const [myInviteCode, setMyInviteCode] = useState<string | null>(null);
  const [myInviteExpiresAt, setMyInviteExpiresAt] = useState<string | null>(null);
  const [partnerCode, setPartnerCode] = useState('');
  const [codeFocused, setCodeFocused] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmUnbindOpen, setConfirmUnbindOpen] = useState(false);
  const [confirmEarlyReleaseOpen, setConfirmEarlyReleaseOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const cooldown = couple?.cooldown ?? null;
  const bindCheck = canBindNewPartner(cooldown);
  const codeInput = (
    <TextInput
      value={partnerCode}
      onChangeText={setPartnerCode}
      placeholder={bindCheck.requiresEarlyRelease ? '新伴侣的 6 位邀请码' : '6 位数字邀请码'}
      accessibilityLabel={bindCheck.requiresEarlyRelease ? '新伴侣的 6 位邀请码' : '输入 TA 的 6 位邀请码'}
      placeholderTextColor={tokens.textSecondary}
      keyboardType="number-pad"
      maxLength={6}
      onFocus={light ? () => setCodeFocused(true) : undefined}
      onBlur={light ? () => setCodeFocused(false) : undefined}
      style={light
        ? [pearl.field, codeFocused && { borderColor: tokens.textAccent }]
        : [styles.input, { color: tokens.textPrimary, borderColor: tokens.l1Border }]}
    />
  );

  const inviteStorageKey = user ? `timemate.invite.${user.id}` : null;
  const persistInvite = useCallback(
    async (code: string | null, expiresAt: string | null) => {
      if (!inviteStorageKey) return;
      try {
        if (code) {
          await SecureStore.setItemAsync(inviteStorageKey, JSON.stringify({ code, expiresAt }));
        } else {
          await SecureStore.deleteItemAsync(inviteStorageKey);
        }
      } catch {}
    },
    [inviteStorageKey],
  );
  const clearInvite = useCallback(() => {
    setMyInviteCode(null);
    setMyInviteExpiresAt(null);
    void persistInvite(null, null);
  }, [persistInvite]);

  // Restore a previously generated invite (leaving the page / restarting no
  // longer loses it) and confirm with the backend it is still the active one;
  // regenerating would invalidate the code already sent to the partner.
  const restoreInvite = useCallback(async () => {
    if (!inviteStorageKey || couple) return;
    const isCurrent = captureSession();
    try {
      const raw = await SecureStore.getItemAsync(inviteStorageKey);
      if (!raw || !isCurrent()) return;
      const saved = JSON.parse(raw) as { code?: string; expiresAt?: string | null };
      if (!saved.code || (saved.expiresAt && Date.parse(saved.expiresAt) <= Date.now())) {
        clearInvite();
        return;
      }
      const client = getConfiguredAuthClient();
      if (client) {
        const active = await client.getActiveInvite().catch(() => null);
        if (!isCurrent()) return;
        if (active && !active.active) {
          clearInvite();
          return;
        }
        if (active?.expiresAt) saved.expiresAt = active.expiresAt;
      }
      setMyInviteCode(saved.code);
      setMyInviteExpiresAt(saved.expiresAt ?? null);
    } catch {}
  }, [inviteStorageKey, couple, clearInvite]);

  // Sync latest relationship state whenever the screen gains focus.
  useFocusEffect(
    useCallback(() => {
      if (tier === 'guest') return;
      void refreshRelationship();
      void restoreInvite();
    }, [tier, refreshRelationship, restoreInvite]),
  );

  // Poll GET /api/v1/me while an invite code is waiting for the partner to join.
  useEffect(() => {
    if (tier === 'guest' || !myInviteCode || couple) {
      return;
    }
    const timer = setInterval(() => {
      void refreshRelationship().then((nextCouple) => {
        if (nextCouple && nextCouple.cooldown.status !== 'released') {
          clearInvite();
          setNotice('已成功与伴侣配对！');
        }
      });
    }, 3000);
    return () => clearInterval(timer);
  }, [tier, myInviteCode, couple, refreshRelationship, clearInvite]);

  if (tier === 'guest') {
    return (
      <Screen safeAreaBottom>
        <ScrollView contentContainerStyle={[styles.scroll, light && styles.lightScroll]}>
          <BackButton onPress={() => router.back()} />
          <GlassSurface level="L2" fillGradient={light ? pearl.blush : undefined} contentStyle={styles.card}>
            <Text style={light ? pearl.sectionTitle : [styles.cardTitle, { color: tokens.textPrimary }]}>登录后即可伴侣配对</Text>
            <Text style={hint}>
              访客模式下暂不支持生成或绑定 6 位邀请码。
            </Text>
            <PrimaryButton
              label="去登录"
              onPress={() => router.replace('/(auth)/login?next=%2Fpairing' as never)}
            />
          </GlassSurface>
        </ScrollView>
      </Screen>
    );
  }

  const runPairingAction = async (
    action: (client: NonNullable<ReturnType<typeof getConfiguredAuthClient>>, isCurrent: () => boolean) => Promise<void>,
  ) => {
    const isCurrent = captureSession();
    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await action(client, isCurrent);
    } catch (err) {
      if (isCurrent()) setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateInvite = () =>
    runPairingAction(async (client, isCurrent) => {
      const { code, expiresAt } = await client.createInvite();
      if (!isCurrent()) return;
      setMyInviteCode(code);
      setMyInviteExpiresAt(expiresAt);
      await persistInvite(code, expiresAt);
    });

  const handleConfirmPair = (confirmReleaseCoupleId?: string) => {
    if (!confirmReleaseCoupleId && !bindCheck.allowed) {
      setError('当前处于关系绑定或冷静期中，请先释放原关系');
      return;
    }
    if (!isValidInviteCode(partnerCode)) {
      setError('请输入有效的 6 位数字邀请码');
      return;
    }
    void runPairingAction(async (client, isCurrent) => {
      const relationship = await client.joinCouple(partnerCode.trim(), confirmReleaseCoupleId);
      if (!isCurrent()) return;
      setCouple(relationshipToCoupleInfo(relationship, null));
      setPartnerCode('');
      clearInvite();
      setConfirmEarlyReleaseOpen(false);
      setNotice('已成功与伴侣配对！');
    });
  };

  const handleOpenEarlyReleaseConfirm = () => {
    if (!isValidInviteCode(partnerCode)) {
      setError('请先输入新伴侣的有效 6 位数字邀请码');
      return;
    }
    setError(null);
    setConfirmEarlyReleaseOpen(true);
  };

  const handleInitiateUnbind = () => {
    if (!couple || !user) return;
    void runPairingAction(async (client, isCurrent) => {
      const relationship = await client.unlinkCouple();
      if (!isCurrent()) return;
      setCouple(relationshipToCoupleInfo(relationship, couple));
      setConfirmUnbindOpen(false);
    });
  };

  const handleRestoreRelation = () => {
    if (!couple) return;
    void runPairingAction(async (client, isCurrent) => {
      const relationship = await client.restoreCouple();
      if (!isCurrent()) return;
      setCouple(relationshipToCoupleInfo(relationship, couple));
      if (relationship.unlinkedAt) {
        setError('已记录你的撤回同意，等待对方也同意后恢复关系');
      }
    });
  };

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={[styles.scroll, light && styles.lightScroll]} keyboardShouldPersistTaps="handled">
        <BackButton onPress={() => router.back()} />

        <Text accessibilityRole="header" style={light ? pearl.pageTitle : [styles.heading, { color: tokens.textPrimary }]}>伴侣配对与冷静期</Text>

        {!couple || cooldown?.status === 'released' ? (
          <PairingPanels summary={<>
            <PairingHero title="邀请 TA 加入 TimeMate" />
            <SecondaryButton
              label="生成我的 6 位邀请码"
              onPress={() => void handleGenerateInvite()}
              disabled={busy}
            />
            {myInviteCode ? (
              <View style={[styles.codeBox, light && styles.lightCodeBox]}>
                <Text style={[styles.generatedCode, { color: tokens.textPrimary }]}>
                  {myInviteCode}
                </Text>
                <Text style={[hint, light && styles.centerText]}>
                  24 小时内有效，单次使用
                  {myInviteExpiresAt
                    ? ` · 有效期至 ${new Date(myInviteExpiresAt).toLocaleString('zh-CN')}`
                    : ''}
                </Text>
                <SecondaryButton
                  label="分享邀请码"
                  onPress={() =>
                    void Share.share({
                      title: 'TimeMate 邀请码',
                      message: `来 TimeMate 和我配对吧，我的 6 位邀请码是 ${myInviteCode}（24 小时内有效，单次使用）`,
                    }).catch(() => {})
                  }
                />
              </View>
            ) : null}

          </>}>
            {light ? (
              <View style={styles.sectionHeading}>
                <View style={styles.iconTile}><Link2 size={20} color={tokens.textAccent} /></View>
                <Text style={[pearl.sectionTitle, styles.wrap]}>输入 TA 的 6 位邀请码</Text>
              </View>
            ) : <Text style={[styles.label, { color: tokens.textSecondary }]}>输入 TA 的 6 位邀请码</Text>}
            {codeInput}
            {error ? <Text style={[styles.error, { color: tokens.danger }, light && styles.lightError]}>{error}</Text> : null}

            <PrimaryButton label="确认配对" onPress={() => handleConfirmPair()} disabled={busy} />
          </PairingPanels>
        ) : cooldown?.status === 'cooling_down' ? (
          <PairingPanels summary={<>
            <Text style={light ? pearl.sectionTitle : [styles.cardTitle, { color: tokens.textPrimary }]}>
              30 天解绑冷静期（剩余 {getCooldownRemainingDays(cooldown)} 天）
            </Text>
            <Text style={hint}>
              双人空间当前处于只读冻结宽限期。双方均同意可撤回恢复；若需提前与新人配对，必须先确认提前结束冷静期并释放原关系。
            </Text>

            {error ? <Text style={[styles.error, { color: tokens.danger }, light && styles.lightError]}>{error}</Text> : null}

            <PrimaryButton label="我同意撤回解绑" onPress={handleRestoreRelation} disabled={busy} />

          </>}>
            <Text style={light ? pearl.sectionTitle : [styles.label, { color: tokens.textSecondary }]}>
              与新人配对（将提前释放原关系）
            </Text>
            {codeInput}
            <DangerButton
              label="提前结束冷静期并与新人配对"
              onPress={handleOpenEarlyReleaseConfirm}
              disabled={busy}
            />
            <SecondaryButton
              label="刷新状态"
              onPress={() => void refreshRelationship()}
              disabled={busy}
            />
          </PairingPanels>
        ) : (
          <PairingPanels summary={<>
            <PairingHero title={`当前伴侣：${couple.partnerNickname}`} paired />
            {notice ? <Text style={[styles.notice, { color: tokens.textAccent }]}>{notice}</Text> : null}
          </>}>
            {light && (
              <View style={styles.sectionHeading}>
                <View style={styles.iconTile}><CalendarClock size={20} color={tokens.textAccent} /></View>
                <Text style={[pearl.sectionTitle, styles.wrap]}>解绑冷静期</Text>
              </View>
            )}
            <Text style={hint}>
              发起解绑后将进入 30 天解绑冷静期，期间双人空间只读冻结，双方同意可撤回。
            </Text>
            <DangerButton
              label="解除伴侣绑定"
              onPress={() => {
                setError(null);
                setConfirmUnbindOpen(true);
              }}
            />
          </PairingPanels>
        )}
      </ScrollView>

      {/* Opaque Confirmation Modal: Initiate Unbind */}
      <Modal
        transparent
        animationType="fade"
        visible={confirmUnbindOpen}
        onRequestClose={() => setConfirmUnbindOpen(false)}
      >
        <View style={backdrop}>
          <DialogFrame>
            {light && <View style={styles.iconTile}><Unlink size={20} color={tokens.textAccent} /></View>}
            <Text style={modalTitle}>确认解除伴侣绑定？</Text>
            <Text style={hint}>
              进入 30 天解绑冷静期后，双人空间将变为只读；满 30 天后共享数据将被清理。
            </Text>
            {error ? <Text style={[styles.error, { color: tokens.danger }, light && styles.lightError]}>{error}</Text> : null}
            <DialogActions>
              <SecondaryButton
                height={light ? 44 : undefined}
                compact
                label="取消"
                onPress={() => setConfirmUnbindOpen(false)}
                disabled={busy}
              />
              <DangerButton
                height={light ? 44 : undefined}
                compact
                label={busy ? '处理中...' : '确认解绑'}
                onPress={handleInitiateUnbind}
                disabled={busy}
              />
            </DialogActions>
          </DialogFrame>
        </View>
      </Modal>

      {/* Opaque Double-Confirmation Modal: Early Cooldown Release */}
      <Modal
        transparent
        animationType="fade"
        visible={confirmEarlyReleaseOpen}
        onRequestClose={() => setConfirmEarlyReleaseOpen(false)}
      >
        <View style={backdrop}>
          <DialogFrame>
            {light && <View style={styles.iconTile}><CalendarClock size={20} color={tokens.textAccent} /></View>}
            <Text style={modalTitle}>
              二次确认：提前结束冷静期？
            </Text>
            <Text style={hint}>
              提前释放原关系后不可撤回，将使用你输入的新邀请码立即配对。
            </Text>
            {error ? <Text style={[styles.error, { color: tokens.danger }, light && styles.lightError]}>{error}</Text> : null}
            <DialogActions>
              <SecondaryButton
                height={light ? 44 : undefined}
                compact
                label="再想想"
                onPress={() => setConfirmEarlyReleaseOpen(false)}
                disabled={busy}
              />
              <DangerButton
                height={light ? 44 : undefined}
                compact
                label={busy ? '处理中...' : '确认释放并配对'}
                onPress={() => couple && handleConfirmPair(couple.id)}
                disabled={busy}
              />
            </DialogActions>
          </DialogFrame>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lightScroll: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 16 },
  lightCard: { padding: 18, gap: 14 },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heroStack: { flexDirection: 'column-reverse', alignItems: 'flex-start' },
  heroText: { gap: 6, flexShrink: 1 },
  pairArt: { width: 106, height: 78, alignSelf: 'center' },
  badge: {
    alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#FFE9CB', borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10,
  },
  badgeText: { fontSize: 12, lineHeight: 18, fontWeight: '600' },
  sectionHeading: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  iconTile: {
    width: 36, height: 36, borderRadius: 12, backgroundColor: '#FFEACD',
    alignItems: 'center', justifyContent: 'center',
  },
  wrap: { flexShrink: 1 },
  lightCodeBox: { borderRadius: 16, backgroundColor: '#FFFCF6', padding: 12, gap: 8 },
  centerText: { textAlign: 'center' },
  lightError: { lineHeight: 20, padding: 10, backgroundColor: '#FCEAE6', borderRadius: 12 },
  lightBackdrop: { backgroundColor: 'rgba(64,40,28,0.34)' },
  scroll: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40, gap: 16 },
  heading: { fontSize: 24, fontWeight: '700' },
  card: { padding: 20, gap: 12 },
  cardTitle: { fontSize: 17, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '500', marginTop: 4 },
  hint: { fontSize: 13, lineHeight: 19 },
  codeBox: { alignItems: 'center', paddingVertical: 8, gap: 4 },
  generatedCode: { fontSize: 28, fontWeight: '700', letterSpacing: 6 },
  input: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 15,
  },
  error: { fontSize: 13 },
  notice: { fontSize: 13, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontSize: 17, fontWeight: '700' },
});
