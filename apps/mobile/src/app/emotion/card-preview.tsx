import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { PageHeader, PrimaryButton, Screen, SecondaryButton } from '@/components/AppChrome';
import { SunsetScene } from '@/components/Illustrations';
import { UserAvatar } from '@/components/UserAvatar';
import { emotions } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import { colors, fonts, spacing, typeScale } from '@/theme';

export default function CardPreviewScreen() {
  const {
    selectedEmotion,
    cardNote,
    statusPhotoSelected,
    statusPhotoUri,
    publishStatusCard,
    currentStatusCard,
  } = usePrototype();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const compact = height < 760;
  const [publishing, setPublishing] = useState(false);
  const [publishedSnapshot, setPublishedSnapshot] = useState<{
    emotion: (typeof emotions)[number];
    note: string;
    hasPhoto: boolean;
    photoUri: string | null;
  } | null>(null);
  const [publishError, setPublishError] = useState<string | null>(null);
  const emotion =
    publishedSnapshot?.emotion ??
    emotions.find((item) => item.key === selectedEmotion) ??
    emotions[0];
  const displayHasPhoto = publishedSnapshot?.hasPhoto ?? statusPhotoSelected;
  const displayPhotoUri =
    publishedSnapshot?.photoUri ??
    statusPhotoUri ??
    currentStatusCard?.photoUrl ??
    null;
  const displayNote =
    publishedSnapshot?.note ?? (cardNote || '今天的心情，想让你知道。');
  const ownerName =
    currentStatusCard?.ownerName ??
    user?.nickname ??
    user?.email.split('@')[0] ??
    '你';

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="预览状态" subtitle="发布后会共享给伴侣，并保存到共同回忆" />

      <View style={styles.card}>
        <View style={styles.tape} />
        {displayHasPhoto ? (
          displayPhotoUri ? (
            <Image
              source={{ uri: displayPhotoUri }}
              style={[styles.photo, compact && styles.mediaCompact]}
              resizeMode="cover"
            />
          ) : (
            <SunsetScene tall={!compact} />
          )
        ) : (
          <View
            style={[
              styles.noPhoto,
              compact && styles.mediaCompact,
              { backgroundColor: emotion.tint },
            ]}
          >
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
          <Text style={styles.noteText}>{displayNote}</Text>
          <View style={styles.signature}>
            <UserAvatar
              avatarKey={currentStatusCard?.ownerAvatarKey ?? user?.avatar_key}
              size={24}
            />
            <Text style={styles.signatureText}>来自{ownerName}</Text>
          </View>
        </View>
      </View>

      {publishError ? (
        <View accessibilityRole="alert" style={styles.errorToast}>
          <Ionicons name="cloud-offline-outline" size={18} color={colors.danger} />
          <Text style={styles.errorToastText}>{publishError}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <SecondaryButton
          label="返回修改"
          icon="create-outline"
          onPress={() => router.back()}
        />
        <PrimaryButton
          label={publishing ? '正在发布…' : '发布新状态'}
          icon="cloud-upload-outline"
          disabled={publishing}
          onPress={() => {
            setPublishError(null);
            setPublishing(true);
            setPublishedSnapshot({
              emotion,
              note: cardNote || '今天的心情，想让你知道。',
              hasPhoto: statusPhotoSelected,
              photoUri: statusPhotoUri ?? currentStatusCard?.photoUrl ?? null,
            });
            void publishStatusCard()
              .then(() => {
                if (typeof router.dismissAll === 'function') {
                  router.dismissAll();
                }
                router.replace('/');
              })
              .catch(() => {
                setPublishedSnapshot(null);
                setPublishError('状态卡片没有发布成功，请检查网络后重试。');
              })
              .finally(() => setPublishing(false));
          }}
        />
      </View>

      <Text style={styles.footnote}>状态会在 48 小时后自动下线，共同回忆中的副本会保留。</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x3,
  },
  card: {
    flexShrink: 1,
    borderRadius: 30,
    backgroundColor: '#FFFDFB',
    padding: spacing.x3,
    gap: spacing.x3,
    transform: [{ rotate: '-1.2deg' }],
    shadowColor: '#554C7B',
    shadowOpacity: 0.16,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 7,
  },
  noPhoto: {
    height: 230,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
  },
  photo: {
    width: '100%',
    height: 230,
    borderRadius: 24,
  },
  mediaCompact: {
    height: 190,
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
  errorToast: {
    borderRadius: 18,
    backgroundColor: 'rgba(255,230,234,0.9)',
    minHeight: 46,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  errorToastText: {
    flex: 1,
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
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
