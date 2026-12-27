import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Paperclip, Trash2, Users } from 'lucide-react-native';

import type { ConflictReviewDetailDto } from '../../contracts/conflictReview';
import { useThemeMode, useThemeTokens } from '../../theme';
import { DangerButton, GhostButton, PrimaryButton, SecondaryButton } from '../Buttons';
import { GlassSurface } from '../GlassSurface';

export interface ReviewPrivacyFooterProps {
  review: ConflictReviewDetailDto;
  onInviteShare: () => void;
  onAcceptShare: () => void;
  onRevokeShare: () => void;
  onArchiveCapsule: () => void;
  onArchiveMemory: () => void;
  onRequestDelete: () => void;
}

/**
 * Privacy controls & next-step actions inside the conflict review detail scroll body.
 */
export function ReviewPrivacyCard({
  review,
  onInviteShare,
  onAcceptShare,
  onRevokeShare,
  onArchiveCapsule,
  onArchiveMemory,
  onRequestDelete,
}: ReviewPrivacyFooterProps) {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const { share, visibility } = review;
  const example = review.id.startsWith('rev-seed-');
  const shared = visibility === 'shared' && share.status === 'accepted';
  const pending = share.status === 'pending';
  const owner = share.role === 'owner';

  if (light) {
    return (
      <View style={styles.footer}>
        {owner || pending ? (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: example }}
            disabled={example}
            onPress={!owner ? onAcceptShare : shared || pending ? onRevokeShare : onInviteShare}
          >
            <GlassSurface
              borderRadius={30}
              fillGradient={['rgba(255,245,226,0.8)', 'rgba(255,223,166,0.77)', 'rgba(255,236,194,0.79)']}
              contentStyle={styles.share}
            >
              <View style={styles.actionTitle}>
                <Users size={18} color={tokens.textPrimary} />
                <Text style={[styles.shareLabel, { color: tokens.textPrimary }]}>
                  {!owner ? '同意共同查看' : shared ? '切回仅自己可见' : pending ? '撤回共同查看邀请' : '邀请 TA 共同查看'}
                </Text>
              </View>
              <Text style={[styles.helper, { color: tokens.textSecondary }]}>
                {shared ? '当前双方共同查看' : pending && owner ? '等待 TA 同意' : '双方同意后才共享'}
              </Text>
            </GlassSurface>
          </Pressable>
        ) : null}
        {owner || shared ? (
          <View style={styles.auxiliary}>
            <Pressable accessibilityRole="button" disabled={example} onPress={onArchiveCapsule} style={styles.action}>
              <Paperclip size={15} color={tokens.textSecondary} />
              <Text style={[styles.actionLabel, { color: tokens.textPrimary }]}>保存到胶囊</Text>
            </Pressable>
            <View style={[styles.divider, { backgroundColor: tokens.textSecondary }]} />
            <Pressable accessibilityRole="button" disabled={example} onPress={onRequestDelete} style={styles.action}>
              <Trash2 size={16} color={tokens.textPrimary} />
              <Text style={[styles.actionLabel, { color: tokens.textPrimary }]}>删除记录</Text>
            </Pressable>
          </View>
        ) : null}
        {shared ? <GhostButton disabled={example} label="存入共同记忆" onPress={onArchiveMemory} /> : null}
      </View>
    );
  }

  const statusLabel =
    visibility === 'shared'
      ? '双方已共同查看（各自视角已解锁）'
      : share.status === 'pending'
        ? share.role === 'owner'
          ? '已发送邀请，等待对方确认'
          : 'TA 邀请你共同查看这份复盘'
        : '仅自己私密可见';

  return (
    <GlassSurface level="L1" contentStyle={styles.card}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: tokens.textPrimary }]}>隐私掌控与后续</Text>
        <Text style={[styles.badge, { color: tokens.textAccent }]}>{statusLabel}</Text>
      </View>

      <View style={styles.btnGrid}>
        {share.status === 'pending' && share.role === 'invitee' ? (
          <PrimaryButton compact label="同意共同查看" onPress={onAcceptShare} />
        ) : visibility === 'shared' || share.status === 'pending' ? (
          <SecondaryButton compact label="切回仅自己可见" onPress={onRevokeShare} />
        ) : (
          <PrimaryButton compact label="邀请对方共同查看" onPress={onInviteShare} />
        )}

        <SecondaryButton compact label="存入情绪胶囊" onPress={onArchiveCapsule} />

        <SecondaryButton
          compact
          label={review.archivedMemoryId ? '已留入回忆' : '存入共同记忆'}
          onPress={onArchiveMemory}
          style={visibility !== 'shared' ? styles.disabledBtn : undefined}
        />

        <DangerButton compact label="删除本次记录" onPress={onRequestDelete} />
      </View>
    </GlassSurface>
  );
}

export function ReviewMediationBar({ onEnterMediation }: { onEnterMediation: () => void }) {
  const tokens = useThemeTokens();
  return (
    <View
      style={[
        styles.footerBar,
        {
          backgroundColor: tokens.overlayOpaqueBg,
          borderTopColor: tokens.l1Border,
        },
      ]}
    >
      <PrimaryButton
        label="带着这些想法，进入双边调解室"
        accessibilityLabel="进入双边调解室"
        onPress={onEnterMediation}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { marginTop: 3, gap: 5 },
  share: { minHeight: 53, justifyContent: 'center', alignItems: 'center' },
  actionTitle: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  shareLabel: { fontSize: 15, fontWeight: '700', lineHeight: 21 },
  helper: { fontSize: 11, fontWeight: '500', lineHeight: 16 },
  auxiliary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 28 },
  divider: { width: 1, height: 13 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  actionLabel: { fontSize: 12, fontWeight: '500', lineHeight: 18 },
  card: { padding: 16, gap: 12 },
  headerRow: { gap: 4 },
  title: { fontSize: 15, fontWeight: '700' },
  badge: { fontSize: 12, fontWeight: '500' },
  btnGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  disabledBtn: { opacity: 0.6 },
  footerBar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 14,
  },
});
