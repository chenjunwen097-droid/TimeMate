import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CtaTopHighlight } from '@/components/ui/CtaTopHighlight';
import { resolveEmotion } from '@/prototype/fixtures';
import { fonts, radius, spacing, type ThemeColors } from '@/theme';
import type { TimeMateTheme } from '@/theme/themeTokens';

import {
  CAPSULE_AMBER,
  capsuleStateFor,
  formatCapsuleDuration,
  type CapsuleEntry,
} from './capsule';

interface CapsuleUnsealSheetProps {
  entry: CapsuleEntry;
  isDark: boolean;
  colors: ThemeColors;
  theme: TimeMateTheme;
  dollBusy: boolean;
  onPlayOnDoll: () => void;
  onPlayOnPhone: () => void;
  onClose: () => void;
  /** 已拆未归档时手动收进年轮册；缺省不显示归档钮。 */
  onArchive?: () => void;
}

/**
 * 拆封/详情浮层（capsule-mailbox-v7 票02，复用原拆封浮层）：
 * 点卡不直接外放（拆播分离）——封蜡裂纹 + 暖光 + 信件卡
 * （发送者 / 时长 / 时间 / 情绪贴纸），再给「在玩偶上听 / 在手机上听」。
 * 未拆不露正文；已拆详情显示转写，并可手动收进年轮册。
 */
export function CapsuleUnsealSheet({
  entry,
  isDark,
  colors,
  theme,
  dollBusy,
  onPlayOnDoll,
  onPlayOnPhone,
  onClose,
  onArchive,
}: CapsuleUnsealSheetProps) {
  const state = capsuleStateFor(entry);
  const color = CAPSULE_AMBER;
  const emotion = entry.emotion ? resolveEmotion(entry.emotion) : null;
  const opened = entry.opened || entry.archived;

  return (
    <View style={styles.overlay}>
      <Pressable
        accessibilityLabel="关闭拆封浮层"
        onPress={onClose}
        style={StyleSheet.absoluteFill}
      >
        <View style={styles.backdrop} />
      </Pressable>

      <View
        style={[
          styles.card,
          {
            backgroundColor: isDark ? 'rgba(38,26,17,0.96)' : 'rgba(255,251,244,0.97)',
            borderColor: isDark ? 'rgba(240,216,184,0.4)' : 'rgba(230,198,165,0.6)',
            shadowColor: '#B88450',
          },
        ]}
      >
        {/* 封蜡裂纹 + 暖光 */}
        <View style={[styles.wax, { backgroundColor: '#C65B4E', shadowColor: color }]}>
          <Ionicons name="close" size={26} color="rgba(255,255,255,0.85)" />
          <Text style={styles.waxText}>封蜡已裂开</Text>
        </View>
        <View style={[styles.warmGlow, { backgroundColor: color }]} />

        <Text style={[styles.title, { color: theme.text.primary }]}>来自 {entry.senderName}</Text>
        <Text style={[styles.meta, { color: theme.text.secondary }]}>
          {`时长 ${formatCapsuleDuration(entry.durationSeconds)} · ${entry.dateLabel}`}
        </Text>
        {emotion ? (
          <View style={[styles.sticker, { backgroundColor: emotion.tint }]}>
            <Text style={[styles.stickerText, { color: emotion.color }]}>{emotion.label}</Text>
          </View>
        ) : (
          <Text style={[styles.meta, { color: theme.text.secondary }]}>没有留下心情贴纸</Text>
        )}
        {entry.demo ? (
          <Text style={[styles.demoNote, { color: theme.text.secondary }]}>演示胶囊 · 仅含文字，无原声音频</Text>
        ) : null}
        {opened && entry.body ? (
          <Text style={[styles.transcript, { color: theme.text.primary }]}>{entry.body}</Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="在玩偶上听"
          disabled={dollBusy}
          onPress={onPlayOnDoll}
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: theme.accent.cta[1] },
            theme.shadow.ctaBloom,
            pressed && !dollBusy && styles.pressed,
            dollBusy && styles.disabled,
          ]}
        >
          <LinearGradient
            colors={theme.accent.cta}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
          />
          {!dollBusy ? <CtaTopHighlight /> : null}
          <Ionicons name="paw-outline" size={18} color={theme.text.onCta} />
          <Text style={[styles.primaryText, { color: theme.text.onCta }]}>
            {dollBusy ? '正在授权玩偶…' : '在玩偶上听'}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="在手机上听"
          onPress={onPlayOnPhone}
          style={({ pressed }) => [
            styles.secondaryButton,
            { borderColor: theme.accent.outlineBtnBorder, backgroundColor: theme.accent.outlineBtnBg },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons name="phone-portrait-outline" size={18} color={theme.accent.outlineBtnText} />
          <Text style={[styles.secondaryText, { color: theme.accent.outlineBtnText }]}>
            在手机上听
          </Text>
        </Pressable>

        {opened && !entry.archived && onArchive ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="收进年轮册"
            onPress={onArchive}
            style={styles.closeLink}
          >
            <Ionicons name="book-outline" size={13} color={theme.text.secondary} />
            <Text style={[styles.closeText, { color: theme.text.secondary }]}>收进年轮册</Text>
          </Pressable>
        ) : null}

        <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeLink}>
          <Ionicons name="lock-closed-outline" size={13} color={theme.text.secondary} />
          <Text style={[styles.closeText, { color: theme.text.secondary }]}>先收起来，稍后再听</Text>
        </Pressable>

        <Text style={[styles.hint, { color: colors.inkSoft ?? theme.text.secondary }]}>
          拆开后光会收成余烬，7 天后自动收进年轮册
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.x5,
    zIndex: 30,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.55)',
  },
  card: {
    width: '100%',
    borderRadius: 24,
    borderWidth: 1,
    padding: spacing.x5,
    alignItems: 'center',
    gap: spacing.x3,
    shadowOpacity: 0.25,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  wax: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.8,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  waxText: {
    color: '#FFFFFF',
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
    marginTop: 2,
  },
  warmGlow: {
    width: 120,
    height: 6,
    borderRadius: 3,
    opacity: 0.7,
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 18,
    fontWeight: '700',
  },
  meta: {
    fontFamily: fonts.body,
    fontSize: 13,
  },
  sticker: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.x4,
    paddingVertical: 6,
  },
  stickerText: {
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  transcript: {
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
    paddingHorizontal: spacing.x2,
  },
  demoNote: {
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  primaryButton: {
    width: '100%',
    minHeight: 50,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    // v4 fixup（票03遗留）：投影载体不带 overflow:'hidden'（会裁 ctaBloom）。
  },
  primaryText: {
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryButton: {
    width: '100%',
    minHeight: 50,
    borderRadius: radius.pill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  secondaryText: {
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '700',
  },
  closeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingTop: spacing.x1,
  },
  closeText: {
    fontFamily: fonts.body,
    fontSize: 12,
  },
  hint: {
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    opacity: 0.6,
  },
});
