import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Paperclip, Trash2, Users } from 'lucide-react-native';

import type { ConflictReviewDetailDto } from '../../contracts/conflictReview';
import { useThemeMode, useThemeTokens } from '../../theme';
import { GhostButton } from '../Buttons';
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

  const foreground = light ? tokens.textPrimary : tokens.ctaText;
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
            fillGradient={!light ? tokens.ctaGradient : ['rgba(255,245,226,0.8)', 'rgba(255,223,166,0.77)', 'rgba(255,236,194,0.79)']}
            contentStyle={styles.share}
          >
            <View style={styles.actionTitle}>
              <Users size={18} color={foreground} />
              <Text style={[styles.shareLabel, { color: foreground }]}>
                {!owner ? '同意共同查看' : shared ? '切回仅自己可见' : pending ? '撤回共同查看邀请' : '邀请 TA 共同查看'}
              </Text>
            </View>
            <Text style={[styles.helper, { color: light ? tokens.textSecondary : foreground }]}>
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
            <Trash2 size={16} color={light ? tokens.textPrimary : tokens.danger} />
            <Text style={[styles.actionLabel, { color: light ? tokens.textPrimary : tokens.danger }]}>删除记录</Text>
          </Pressable>
        </View>
      ) : null}
      {shared ? <GhostButton disabled={example} label="存入共同记忆" onPress={onArchiveMemory} /> : null}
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
});
