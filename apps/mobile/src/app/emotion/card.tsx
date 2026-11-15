import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { PageHeader, PrimaryButton, Screen, SectionTitle, sharedStyles } from '@/components/AppChrome';
import { emotions } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { EmotionKey } from '@/prototype/types';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

export default function EmotionCardScreen() {
  const {
    selectedEmotion,
    setSelectedEmotion,
    cardNote,
    setCardNote,
    statusPhotoSelected,
    setStatusPhotoSelected,
  } = usePrototype();

  return (
    <Screen>
      <PageHeader title="状态卡片" subtitle="设置你今天想和 TA 共享的状态" />

      <View style={styles.prompt}>
        <View style={styles.promptOrb}>
          <Ionicons name="cloud-outline" size={23} color={colors.lavenderDark} />
        </View>
        <View style={styles.promptCopy}>
          <Text style={styles.promptTitle}>48 小时后自动下线</Text>
          <Text style={styles.promptBody}>发布后会保存到共同回忆，也可以随时更换。</Text>
        </View>
      </View>

      <SectionTitle title="此刻更像哪一种？" />
      <View style={styles.emotionGrid}>
        {emotions.map((emotion) => {
          const selected = selectedEmotion === emotion.key;
          return (
            <Pressable
              key={emotion.key}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setSelectedEmotion(emotion.key as EmotionKey)}
              style={({ pressed }) => [styles.emotionButton, pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.emotionFace,
                  { backgroundColor: emotion.tint, borderColor: selected ? emotion.color : 'transparent' },
                ]}
              >
                <Ionicons
                  name={emotion.icon as keyof typeof Ionicons.glyphMap}
                  size={22}
                  color={emotion.color}
                />
              </View>
              <Text style={[styles.emotionLabel, selected && { color: emotion.color }]}>{emotion.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <SectionTitle title="想对 TA 说什么？" hint={`${cardNote.length}/120`} />
      <TextInput
        accessibilityLabel="卡片文字"
        multiline
        maxLength={120}
        value={cardNote}
        onChangeText={setCardNote}
        placeholder="今天想分享的心情..."
        placeholderTextColor="rgba(102,99,126,0.55)"
        style={[sharedStyles.input, styles.cardInput]}
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => setStatusPhotoSelected(!statusPhotoSelected)}
        style={[styles.photoSlot, statusPhotoSelected && styles.photoSlotSelected]}
      >
        <Ionicons
          name={statusPhotoSelected ? 'checkmark-circle' : 'camera-outline'}
          size={24}
          color={statusPhotoSelected ? colors.mintDark : colors.lavenderDark}
        />
        <View>
          <Text style={styles.photoTitle}>{statusPhotoSelected ? '已选择一张照片' : '加一张照片'}</Text>
          <Text style={styles.photoBody}>
            {statusPhotoSelected ? '点按可移除，正式版本将支持相册上传' : '可选，让状态更有画面'}
          </Text>
        </View>
      </Pressable>

      <PrimaryButton
        label="预览我的状态"
        icon="arrow-forward"
        onPress={() => router.push('/emotion/card-preview')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  prompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x4,
    backgroundColor: 'rgba(241,239,255,0.84)',
    borderRadius: radius.large,
  },
  promptOrb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  promptCopy: {
    flex: 1,
    gap: 2,
  },
  promptTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  promptBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  emotionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  emotionButton: {
    width: '31.5%',
    minHeight: 88,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
  },
  emotionFace: {
    width: 58,
    height: 58,
    borderRadius: 22,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emotionLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  cardInput: {
    minHeight: 118,
    textAlignVertical: 'top',
  },
  photoSlot: {
    minHeight: 74,
    borderRadius: radius.large,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(96,99,171,0.22)',
    backgroundColor: 'rgba(255,255,255,0.45)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  photoSlotSelected: {
    borderStyle: 'solid',
    borderColor: 'rgba(59,121,103,0.22)',
    backgroundColor: 'rgba(223,244,235,0.62)',
  },
  photoTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  photoBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  pressed: {
    opacity: 0.72,
    transform: [{ scale: 0.98 }],
  },
});
