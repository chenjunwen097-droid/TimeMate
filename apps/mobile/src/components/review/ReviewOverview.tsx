import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { ChevronDown, ChevronRight, LockKeyhole } from 'lucide-react-native';
import { getConfiguredAuthClient } from '../../auth/authClient';
import type { ConflictReviewDetailDto } from '../../contracts/conflictReview';
import { useAuth, usePartnerChat } from '../../providers';
import { EVIDENCE_GATE_THRESHOLDS, GUARD_STATUS_LABELS, type GuardStatus } from '../../state/guardReview';
import { useThemeMode, useThemeTokens } from '../../theme';
import { PortraitImage } from '../PortraitImage';
import { warmGlass } from '../../theme/warmGlass';
import { BackButton, GhostButton, PrimaryButton, SecondaryButton } from '../Buttons';
import { GlassSurface } from '../GlassSurface';

export const blushGlass = [
  'rgba(255,250,245,0.80)', 'rgba(255,245,242,0.64)', 'rgba(252,211,214,0.72)',
] as const;

/** Realtime revocation may arrive before the cached report body is replaced. */
export function canReadReview(review: ConflictReviewDetailDto | null) {
  return review?.share.role === 'owner' ||
    (review?.visibility === 'shared' && review.share.status === 'accepted');
}

export function PearlReviewHeader({ guardStatus }: { guardStatus?: GuardStatus }) {
  const tokens = useThemeTokens();
  const dark = useThemeMode() === 'dark';
  const router = useRouter();
  const review = guardStatus !== undefined;
  const active = guardStatus === 'active';
  return (
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <BackButton style={styles.back} onPress={() => router.back()} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={review ? undefined : '打开麦麦守护与偏好'}
          style={{ maxWidth: '100%' }}
          hitSlop={6}
          onPress={() => router.push('/profile/mamai-settings' as never)}
        >
          <GlassSurface borderRadius={24} contentStyle={styles.status}>
            {review ? <View style={[styles.dot, { backgroundColor: active ? (dark ? warmGlass.color.mint : '#63C99F') : (dark ? warmGlass.color.icon : '#AB9A8D') }]} /> : null}
            <Text style={[styles.meta, { color: review && !dark ? tokens.textSecondary : tokens.textPrimary }]}>
              {review ? '沟通守护' + (active ? '已开启' : GUARD_STATUS_LABELS[guardStatus]) : '守护与偏好'}
            </Text>
          </GlassSurface>
        </Pressable>
      </View>
      <Text accessibilityRole="header" style={[styles.title, { color: tokens.textPrimary }]}>
        {review ? '沟通复盘' : '相处档案'}
      </Text>
      <Text style={[styles.subtitle, { color: tokens.textSecondary }]}>
        {review ? '回看一次沟通，慢慢理解彼此的需要。' : '记录那些让相处更舒服的小事情。'}
      </Text>
      <View style={[styles.privacy, review && { marginTop: 10 }]}>
        <LockKeyhole color={tokens.textSecondary} size={15} />
        <Text style={[styles.meta, { color: tokens.textSecondary, flexShrink: 1 }]}>
          {review ? '复盘默认仅自己可见 · 不站队、不打分' : '个人偏好仅你自己可见，随时可改'}
        </Text>
      </View>
    </View>
  );
}

type Readiness = 'checking' | 'insufficient' | 'ready' | 'failed';

export function ReviewGeneration({
  active, generating, onGenerate,
}: { active: boolean; generating: boolean; onGenerate: () => Promise<void> }) {
  const tokens = useThemeTokens();
  const dark = useThemeMode() === 'dark';
  const [expanded, setExpanded] = useState(false);
  const [readiness, setReadiness] = useState<Readiness>('checking');
  const [refresh, setRefresh] = useState(0);
  const limits = EVIDENCE_GATE_THRESHOLDS;

  // Read-only preflight. Never infer eligibility from old reviews or private chat.
  useFocusEffect(useCallback(() => {
    if (!active) return;
    let current = true;
    const client = getConfiguredAuthClient();
    if (!client) {
      setReadiness('failed');
      return;
    }
    setReadiness('checking');
    client.apiClient.request<{ sufficient_evidence: boolean }>({
      method: 'GET', path: '/api/v1/review',
    }).then((result) => {
      if (current) setReadiness(result.sufficient_evidence === true ? 'ready' : 'insufficient');
    }).catch(() => {
      if (current) setReadiness('failed');
    });
    return () => { current = false; };
  }, [active, refresh]));

  const ready = active && readiness === 'ready';
  const checking = active && readiness === 'checking';
  const failed = active && readiness === 'failed';
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <GlassSurface fillGradient={dark ? warmGlass.rose : blushGlass} contentStyle={styles.hero}>
      <PortraitImage
        amber={dark}
        accessible={false}
        source={require('../../../assets/images/mamai-avatar.png')}
        style={styles.mamai}
        resizeMode="contain"
      />
      <Text style={[styles.cardTitle, { color: tokens.textPrimary, textAlign: 'center' }]}>
        {!active ? '沟通守护未生效' : checking || failed ? '查看复盘条件' :
          ready ? '可以回看这次沟通了' : '还没有可以复盘的对话'}
      </Text>
      <Text style={[styles.description, { color: tokens.textSecondary }]}>
        {!active ? '双方开启沟通守护后，麦麦才会整理授权对话，不会回溯开启前的聊天。'
          : failed ? '暂时无法检查生成条件，请检查网络后重试。'
          : checking ? '正在检查双方授权的对话是否足够。'
          : ready ? '麦麦只根据双方授权的对话整理。复盘结果默认仅你自己可见。'
          : '麦麦只根据双方授权的对话整理。现在的内容还不足以看清双方的感受。'}
      </Text>
      {failed ? (
        <GhostButton label="重新检查" onPress={() => setRefresh(n => n + 1)} />
      ) : (
        <Text style={[styles.hint, { color: tokens.textSecondary }]}>不必为了生成复盘而特意聊天。</Text>
      )}
      <PrimaryButton
        label={generating ? '正在生成…' : '生成复盘'}
        height={40}
        disabled={!ready || generating}
        onPress={onGenerate}
        style={styles.generate}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        onPress={() => setExpanded(!expanded)}
        style={[styles.conditions, { borderTopColor: tokens.l1Border }]}
      >
        <Text style={[styles.meta, { color: tokens.textPrimary }]}>{expanded ? '收起生成条件' : '查看生成条件'}</Text>
        <Chevron size={16} color={tokens.textSecondary} />
      </Pressable>
      {expanded ? (
        <Text style={[styles.conditionText, { color: tokens.textSecondary }]}>
          双方开启守护后，最近 {limits.windowDays} 天内需有至少 {limits.minBidirectionalTurns} 个有效双向回合，双方各至少 {limits.minContributionsPerSide} 条可分析表达，并有至少 {limits.minSubstantiveContributions} 条实质内容。这些条件只用于判断信息是否足够，不代表关系进度。
        </Text>
      ) : null}
    </GlassSurface>
  );
}

export function ReviewInvitation() {
  const tokens = useThemeTokens();
  const dark = useThemeMode() === 'dark';
  const router = useRouter();
  const { user, couple } = useAuth();
  const { messages, sendBilateralInviteMessage } = usePartnerChat();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [invitationId, setInvitationId] = useState<string | null>(null);
  const invitation = status === 'sent' && invitationId
    ? messages?.find(message => message.id === 'local-invite-' + invitationId) : undefined;
  const accepted = invitation?.invitationAccepted;
  const expired = invitation?.invitationExpired;
  const waiting = status === 'sent' && !accepted && !expired;
  const disabled = status === 'sending' || waiting;
  const label = accepted ? '进入双边沟通' : status === 'sending' ? '正在邀请…'
    : waiting ? '等待 TA 同意' : '邀请 TA 一起聊聊';
  const hint = accepted ? 'TA 已同意这次邀请，可以一起沟通了。'
    : expired ? '邀请已过期，可以重新邀请。'
    : status === 'failed' ? '邀请没能发出，请稍后重试。'
    : waiting ? '邀请已发出，TA 可以自行决定是否加入。' : '双方同意后进入';
  const invite = async () => {
    if (!user || !couple || !getConfiguredAuthClient()) {
      setStatus('failed');
      return;
    }
    setInvitationId(null);
    setStatus('sending');
    try {
      setStatus(await sendBilateralInviteMessage(setInvitationId) ? 'sent' : 'failed');
    } catch {
      setStatus('failed');
    }
  };
  const onPress = accepted ? () => router.push('/mediation?mode=bilateral' as never) : invite;
  return (
    <GlassSurface fillGradient={dark ? warmGlass.honey : blushGlass} contentStyle={styles.invite}>
      <Text style={[styles.cardTitle, { color: tokens.textPrimary }]}>想好好聊一次？</Text>
      <Text style={[styles.subtitle, { color: tokens.textSecondary }]}>准备好时，可以邀请 TA 一起沟通。</Text>
      {dark && !disabled ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled }}
          onPress={onPress}
          hitSlop={4}
          style={({ pressed }) => [
            styles.inviteButton, styles.outline,
            pressed && { backgroundColor: warmGlass.color.cocoaGlass },
          ]}
        >
          <Text style={styles.inviteLabel}>{label}</Text>
        </Pressable>
      ) : (
        <SecondaryButton label={label} disabled={disabled} onPress={onPress} height={40} style={styles.inviteButton} />
      )}
      <Text accessibilityLiveRegion="polite" style={[styles.hint, { color: status === 'failed' ? tokens.danger : tokens.textSecondary }]}>
        {hint}
      </Text>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  header: { paddingLeft: 5 },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6, alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  back: { minHeight: 44, paddingHorizontal: 0 },
  status: { minHeight: 32, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  title: { fontSize: 24, fontWeight: '700', lineHeight: 34 },
  subtitle: { fontSize: 13, fontWeight: '500', lineHeight: 20, marginTop: 4 },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  meta: { fontSize: 12.5, lineHeight: 18, fontWeight: '600', flexShrink: 1 },
  hero: { alignItems: 'center', paddingHorizontal: 21, paddingTop: 26, paddingBottom: 4 },
  mamai: { width: 62, height: 62, marginBottom: 10, shadowColor: '#93531F', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.2, shadowRadius: 5 },
  cardTitle: { fontSize: 18, fontWeight: '700', lineHeight: 26 },
  description: { fontSize: 13, fontWeight: '500', lineHeight: 21, marginTop: 8, paddingHorizontal: 17, textAlign: 'center' },
  hint: { fontSize: 12, lineHeight: 18, textAlign: 'center', marginTop: 10 },
  generate: { width: '90%', marginVertical: 16 },
  conditions: { width: '100%', minHeight: 48, borderTopWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  conditionText: { fontSize: 13, lineHeight: 21, paddingBottom: 14 },
  invite: { paddingHorizontal: 22, paddingTop: 19, paddingBottom: 14 },
  inviteButton: { marginTop: 16 },
  outline: {
    minHeight: 40, borderWidth: 1, borderRadius: 999, paddingHorizontal: 20, justifyContent: 'center',
    borderColor: warmGlass.color.action + 'A6', backgroundColor: warmGlass.color.deepInset + '70',
  },
  inviteLabel: { color: warmGlass.color.action, fontSize: 15, fontWeight: '600', lineHeight: 22, textAlign: 'center' },
});
