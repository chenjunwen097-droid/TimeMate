import { Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { MaskedCapsuleView } from '../state/capsule';
import { useThemeMode, useThemeTokens } from '../theme';
import { pearl } from '../theme/pearl';
import { CapsuleArt } from './CapsuleArt';
import { MessageVoice } from './MessageVoice';
import { X } from 'lucide-react-native';
import { IconButton, PrimaryButton, SecondaryButton } from './Buttons';
import { GlassSurface } from './GlassSurface';

export interface CapsuleUnsealSheetProps {
  visible: boolean;
  capsule: MaskedCapsuleView | null;
  busy: boolean;
  notice: string | null;
  onClose: () => void;
  onUnseal: (capsuleId: string) => void;
  onArchive: (capsuleId: string) => void;
}

/**
 * Pure-software capsule unseal overlay (`spec.md` §2.3.10 & §6.2):
 * - Opaque `GlassSurface level="L2" opaque` backdrop prevents text ghosting.
 * - NO hardware doll playback button.
 * - Never renders body, transcript, or audio player while `isSealed` is true.
 */
export function CapsuleUnsealSheet({
  visible,
  capsule,
  busy,
  notice,
  onClose,
  onUnseal,
  onArchive,
}: CapsuleUnsealSheetProps) {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const { height, width, fontScale } = useWindowDimensions();
  const stackActions = light && (width < 360 || fontScale > 1.25);

  if (!visible || !capsule) {
    return null;
  }

  const showSealedCover = capsule.direction === 'received' && capsule.isSealed;
  const canUnseal = showSealedCover && capsule.isDelivered;
  const canArchive = !capsule.isSealed && capsule.capsuleArchivedAt === null;

  return (
    <Modal transparent animationType="fade" visible onRequestClose={onClose}>
      <View style={[styles.backdrop, light && pearl.scrim]}>
        <GlassSurface
          level="L2"
          opaque
          borderRadius={28}
          style={styles.sheetOuter}
          contentStyle={[
            styles.sheetContent,
            light && pearl.paper,
            light && showSealedCover && styles.lightCover,
            light && { maxHeight: Math.round(height * 0.9) },
          ]}
        >
          <View style={[styles.header, light && styles.lightHeader]}>
            <View style={[styles.headerLeft, light && styles.shrink]}>
              {(!light || !showSealedCover) && <CapsuleArt size={44} glowing={capsule.isSealed} />}
              <View style={light && styles.shrink}>
                <Text
                  accessibilityRole="header"
                  numberOfLines={light ? 2 : undefined}
                  style={[styles.title, { color: tokens.textPrimary }, light && pearl.sectionTitle]}
                >
                  {capsule.senderLabel}
                </Text>
                <Text style={[styles.subtitle, { color: tokens.textSecondary }, light && pearl.description]}>
                  {'封存信件'}
                  {capsule.isWelcomeDemo ? ' · 内置演示' : ''}
                </Text>
              </View>
            </View>
            <IconButton icon={X} label="关闭" size={light ? 36 : 32} onPress={onClose} />
          </View>

          {notice ? (
            <Text accessibilityRole="alert" style={{ color: light ? tokens.danger : tokens.textAccent }}>{notice}</Text>
          ) : null}
          {showSealedCover ? (
            <ScrollView contentContainerStyle={styles.sealedBox} style={styles.shrink} bounces={false}>
              <CapsuleArt size={120} glowing />
              <Text style={[styles.sealedHint, { color: tokens.textSecondary }]}>
                {capsule.isDelivered
                  ? capsule.isWelcomeDemo || capsule.isLocalSimulated
                    ? '这枚情感胶囊已封存（本机演示），轻点拆封后才能看到里面写了什么。'
                    : '这枚情感胶囊已封存，轻点拆封后才能看到里面写了什么。'
                  : '尚未到达定时寄出时间，内容处于严密保护中。'}
              </Text>
              {capsule.hasVoice ? (
                <Text style={[styles.voiceTag, { color: tokens.textAccent }, light && styles.lightTag]}>
                  内含一段封存原声（拆封后可收听）
                </Text>
              ) : null}
              {canUnseal ? (
                <PrimaryButton
                  label={busy ? '正在确认…' : '轻点拆封'}
                  style={light && styles.unsealAction}
                  disabled={busy}
                  onPress={() => onUnseal(capsule.id)}
                />
              ) : null}
            </ScrollView>
          ) : (
            <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyContent}>
              {capsule.content ? (
                <Text style={[styles.letterText, { color: tokens.textPrimary }]}>
                  {capsule.content}
                </Text>
              ) : null}

              {!capsule.isSealed && capsule.hasVoice ? (
                <MessageVoice
                  messageId={capsule.id}
                  uri={capsule.audioUrl}
                  durationSec={capsule.audioDurationSec}
                  label="点击收听封存的原声"
                />
              ) : null}

              {capsule.transcript ? (
                <View style={[styles.transcriptBox, { borderColor: tokens.l1Border }, light && pearl.halo]}>
                  <Text style={[styles.transcriptLabel, { color: tokens.textSecondary }]}>
                    封存转写预览
                  </Text>
                  <Text style={[styles.transcriptText, { color: tokens.textPrimary }]}>
                    {capsule.transcript}
                  </Text>
                </View>
              ) : null}

              <View style={[styles.footerActions, stackActions && styles.stacked]}>
                {canArchive ? (
                  <SecondaryButton
                    flex={!stackActions}
                    label={busy ? '正在确认…' : '收进年轮册'}
                    disabled={busy}
                    onPress={() => onArchive(capsule.id)}
                  />
                ) : null}
                <SecondaryButton flex={!stackActions} label="合上" onPress={onClose} />
              </View>
            </ScrollView>
          )}
        </GlassSurface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  lightCover: { backgroundColor: '#FFF8EE' },
  lightHeader: { gap: 12, borderBottomColor: 'rgba(123,88,61,0.14)', borderBottomWidth: 1, paddingBottom: 12 },
  shrink: { flexShrink: 1 },
  lightTag: { lineHeight: 18, textAlign: 'center' },
  unsealAction: { marginTop: 8, minWidth: 172 },
  stacked: { flexDirection: 'column' },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  sheetOuter: {
    width: '100%',
    maxWidth: 380,
  },
  sheetContent: {
    padding: 20,
    gap: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '700' },
  subtitle: { fontSize: 12 },
  sealedBox: {
    alignItems: 'center',
    paddingVertical: 14,
    gap: 12,
  },
  sealedHint: {
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
  voiceTag: { fontSize: 12, fontWeight: '600' },
  bodyScroll: { maxHeight: 360 },
  bodyContent: { gap: 14 },
  letterText: { fontSize: 15, lineHeight: 24 },
  transcriptBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  transcriptLabel: { fontSize: 11, fontWeight: '600' },
  transcriptText: { fontSize: 13, lineHeight: 19 },
  footerActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
});
