import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { PageHeader, PrimaryButton, Screen, SecondaryButton } from '@/components/AppChrome';
import { SunsetScene } from '@/components/Illustrations';
import { emotions } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function CardPreviewScreen() {
  const { selectedEmotion, cardNote, cardMessage, cardSaved, cardSent, saveCard, sendCard } =
    usePrototype();
  const emotion = emotions.find((item) => item.key === selectedEmotion) ?? emotions[0];

  return (
    <Screen>
      <PageHeader title="预览卡片" subtitle="确认后可以保存或发给林屿" />

      <View style={styles.card}>
        <View style={styles.tape} />
        <SunsetScene tall />
        <View style={styles.cardCopy}>
          <View style={[styles.emotionBadge, { backgroundColor: emotion.tint }]}>
            <Ionicons
              name={emotion.icon as keyof typeof Ionicons.glyphMap}
              size={16}
              color={emotion.color}
            />
            <Text style={[styles.emotionBadgeText, { color: emotion.color }]}>{emotion.label}</Text>
          </View>
          <Text style={styles.noteText}>{cardNote || '今天的心情，想让你知道。'}</Text>
          <View style={styles.signature}>
            <Ionicons name="heart" size={14} color="#D97784" />
            <Text style={styles.signatureText}>来自晚晚</Text>
          </View>
        </View>
      </View>

      {cardMessage ? (
        <View style={styles.toast}>
          <Ionicons
            name={cardSent ? 'paper-plane-outline' : 'checkmark-circle-outline'}
            size={18}
            color={colors.mintDark}
          />
          <Text style={styles.toastText}>{cardMessage}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <SecondaryButton label={cardSaved ? '已保存' : '保存到素材库'} icon="download-outline" onPress={saveCard} />
        <PrimaryButton label={cardSent ? '已发送' : '发送给 TA'} icon="paper-plane-outline" onPress={sendCard} />
      </View>

      <Text style={styles.footnote}>卡片发送后会成为一张独立的共享快照。</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 30,
    backgroundColor: '#FFFDFB',
    padding: spacing.x4,
    gap: spacing.x4,
    transform: [{ rotate: '-1.2deg' }],
    shadowColor: '#554C7B',
    shadowOpacity: 0.16,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 7,
  },
  tape: {
    position: 'absolute',
    width: 74,
    height: 24,
    backgroundColor: 'rgba(255,238,195,0.78)',
    top: -10,
    alignSelf: 'center',
    transform: [{ rotate: '4deg' }],
    zIndex: 2,
  },
  cardCopy: {
    paddingHorizontal: spacing.x2,
    paddingBottom: spacing.x2,
    gap: spacing.x3,
  },
  emotionBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: spacing.x3,
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  emotionBadgeText: {
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '700',
  },
  noteText: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 30,
    fontWeight: '600',
  },
  signature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
  },
  signatureText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  toast: {
    borderRadius: 18,
    backgroundColor: 'rgba(223,244,235,0.9)',
    minHeight: 46,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  toastText: {
    color: colors.mintDark,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  footnote: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
  },
});
