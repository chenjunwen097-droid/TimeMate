import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { PageHeader, PrimaryButton, Screen, SecondaryButton } from '@/components/AppChrome';
import { SunsetScene } from '@/components/Illustrations';
import { emotions } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function CardPreviewScreen() {
  const {
    selectedEmotion,
    cardNote,
    statusPhotoSelected,
    publishStatusCard,
  } = usePrototype();
  const [published, setPublished] = useState(false);
  const emotion = emotions.find((item) => item.key === selectedEmotion) ?? emotions[0];

  return (
    <Screen>
      <PageHeader title="预览状态" subtitle="发布后会共享给林屿，并保存到共同回忆" />

      <View style={styles.card}>
        <View style={styles.tape} />
        {statusPhotoSelected ? (
          <SunsetScene tall />
        ) : (
          <View style={[styles.noPhoto, { backgroundColor: emotion.tint }]}>
            <Ionicons
              name={emotion.icon as keyof typeof Ionicons.glyphMap}
              size={54}
              color={emotion.color}
            />
            <Text style={[styles.noPhotoText, { color: emotion.color }]}>{emotion.label}</Text>
          </View>
        )}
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

      {published ? (
        <View style={styles.toast}>
          <Ionicons
            name="checkmark-circle-outline"
            size={18}
            color={colors.mintDark}
          />
          <Text style={styles.toastText}>状态已发布，48 小时后自动下线，并已保存到共同回忆。</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <SecondaryButton
          label={published ? '查看共同回忆' : '返回修改'}
          icon={published ? 'images-outline' : 'create-outline'}
          onPress={() => (published ? router.push('/memories') : router.back())}
        />
        <PrimaryButton
          label={published ? '已发布' : '发布新状态'}
          icon="cloud-upload-outline"
          disabled={published}
          onPress={() => {
            publishStatusCard();
            setPublished(true);
          }}
        />
      </View>

      <Text style={styles.footnote}>状态会在 48 小时后自动下线，共同回忆中的副本会保留。</Text>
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
  noPhoto: {
    height: 300,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  noPhotoText: {
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '700',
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
