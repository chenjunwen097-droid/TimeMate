import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { PageHeader, PrimaryButton, Screen } from '@/components/AppChrome';
import { EmotionIcon } from '@/components/EmotionIcon';
import { manualKeyboardPadding, useKeyboardMetrics } from '@/components/keyboardOverlap';
import { UserAvatar } from '@/components/UserAvatar';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';
import { emotions, resolveEmotion } from '@/prototype/fixtures';
import { usePrototype } from '@/prototype/PrototypeContext';
import type { EmotionKey } from '@/prototype/types';
import { fonts, radius, shadow, spacing, type ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export default function EmotionCardScreen() {
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const {
    selectedEmotion,
    setSelectedEmotion,
    cardNote,
    setCardNote,
    statusPhotoSelected,
    setStatusPhotoSelected,
    statusPhotoUri,
    setStatusPhotoUri,
    setStatusPhotoObjectKey,
    statusSyncState,
  } = usePrototype();
  const { request, user } = useAuth();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const compact = height < 760;
  const keyboardMetrics = useKeyboardMetrics();
  const keyboardPadding = manualKeyboardPadding(
    Platform.OS,
    keyboardMetrics.visible,
    keyboardMetrics.height,
  );
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const activeEmotion = resolveEmotion(selectedEmotion);
  const ownerName = user?.nickname ?? user?.email.split('@')[0] ?? '你';

  const pickPhoto = async () => {
    // 访客/未配对没有共享同步通道，选图前就说清，不让上传失败冒充网络问题。
    if (statusSyncState === 'fixture') {
      setPhotoError(
        user
          ? '配对后才能同步状态照片，去「我的」邀请伴侣吧。'
          : '登录并配对后才能同步状态照片，先去「我的」登录吧。',
      );
      return;
    }
    setPhotoError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setPhotoError('需要相册权限才能选择状态照片。');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.85,
    });
    if (picked.canceled) return;
    setUploadingPhoto(true);
    try {
      const asset = picked.assets[0];
      const contentType = asset.mimeType || 'image/jpeg';
      const uploaded = await uploadLocalMedia(request, {
        kind: 'image',
        uri: asset.uri,
        contentType,
        sizeBytes: asset.fileSize ?? 1,
        fileName: asset.fileName || `status-${Date.now()}.jpg`,
      });
      setStatusPhotoUri(asset.uri);
      setStatusPhotoObjectKey(uploaded.object_key);
      setStatusPhotoSelected(true);
    } catch {
      setPhotoError('照片没有上传成功，请检查网络后重试。');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const clearPhoto = () => {
    setStatusPhotoSelected(false);
    setStatusPhotoUri(null);
    setStatusPhotoObjectKey(null);
  };

  return (
    <Screen scroll={false} padded={false} bottomInset={false} silkBackdrop>
      <KeyboardAvoidingView
        style={[
          styles.flex,
          styles.screen,
          {
            paddingHorizontal: spacing.x5,
            paddingTop: spacing.x3,
            paddingBottom: keyboardMetrics.visible
              ? Math.max(keyboardPadding + 8, 12)
              : Math.max(insets.bottom + 12, 18),
          },
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <PageHeader title="状态卡片" />

        <View style={styles.polaroid}>
          <View style={styles.tape} />

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={statusPhotoSelected ? '更换照片' : '加一张照片'}
            disabled={uploadingPhoto}
            onPress={() => void pickPhoto()}
            style={({ pressed }) => [
              styles.photoFrame,
              (compact || keyboardMetrics.visible) && styles.photoFrameCompact,
              pressed && styles.pressed,
            ]}
          >
            {statusPhotoSelected && statusPhotoUri ? (
              <>
                <Image
                  source={{ uri: statusPhotoUri }}
                  style={styles.photoImage}
                  resizeMode="cover"
                />
                <View style={styles.photoCornerActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="移除照片"
                    onPress={clearPhoto}
                    style={styles.removePhotoBtn}
                  >
                    <Ionicons name="close" size={14} color={themeColors.white} />
                    <Text style={styles.removePhotoText}>移除</Text>
                  </Pressable>
                </View>
              </>
            ) : uploadingPhoto ? (
              <View style={styles.photoPlaceholder}>
                <ActivityIndicator color={themeColors.amber} />
                <Text style={styles.photoPlaceholderTitle}>正在洗出照片…</Text>
              </View>
            ) : (
              <View style={[styles.photoPlaceholder, { backgroundColor: themeColors.surfaceRaised }]}>
                <View style={[styles.moodOrbit, { backgroundColor: activeEmotion.tint }]}>
                  <EmotionIcon emotionKey={activeEmotion.key} size={34} />
                </View>
                <Text style={styles.photoPlaceholderTitle}>轻点添一张此刻照片（可选）</Text>
                <Text style={styles.photoPlaceholderSub}>不传照片也会保留这枚心情光影</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.polaroidCopy}>
            <View style={styles.polaroidMetaRow}>
              <View style={styles.polaroidMoodBadge}>
                <EmotionIcon emotionKey={activeEmotion.key} size={16} />
                <Text style={styles.polaroidMoodText}>{activeEmotion.label}</Text>
              </View>
              <Text style={styles.charCount}>{cardNote.length}/120</Text>
            </View>

            <TextInput
              accessibilityLabel="卡片文字"
              multiline
              maxLength={120}
              value={cardNote}
              onChangeText={setCardNote}
              placeholder="点击这里，在相纸下方写给 TA 的话…"
              placeholderTextColor="rgba(110, 96, 83, 0.56)"
              selectionColor={themeColors.amber}
              style={styles.polaroidInput}
            />

            <View style={styles.signatureRow}>
              <UserAvatar
                avatarKey={user?.avatar_key}
                avatarUrl={user?.avatar_url}
                size={22}
              />
              <Text style={styles.signatureText}>来自 {ownerName}</Text>
            </View>
          </View>
        </View>

        {photoError ? (
          <Text accessibilityRole="alert" style={styles.photoError}>
            {photoError}
          </Text>
        ) : null}

        {!keyboardMetrics.visible ? (
          <View style={styles.moodStrip}>
            {emotions.map((emotion) => {
              const selected = activeEmotion.key === emotion.key;
              return (
                <Pressable
                  key={emotion.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setSelectedEmotion(emotion.key as EmotionKey)}
                  style={({ pressed }) => [
                    styles.moodChip,
                    selected && styles.moodChipSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <View
                    style={[
                      styles.moodIconBox,
                      {
                        backgroundColor: emotion.tint,
                        borderColor: selected ? emotion.color : 'transparent',
                      },
                    ]}
                  >
                    <EmotionIcon emotionKey={emotion.key} size={26} />
                  </View>
                  <Text
                    numberOfLines={1}
                    style={[
                      styles.moodChipLabel,
                      selected && styles.moodChipLabelSelected,
                    ]}
                  >
                    {emotion.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        <PrimaryButton
          label="预览我的状态"
          icon="arrow-forward"
          onPress={() => router.push('/emotion/card-preview')}
        />
      </KeyboardAvoidingView>
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  flex: {
    flex: 1,
  },
  screen: {
    gap: spacing.x2,
    justifyContent: 'space-between',
  },
  polaroid: {
    flex: 1,
    borderRadius: 24,
    backgroundColor: colors.diaryPaper,
    borderWidth: 1,
    borderColor: colors.diaryPaperEdge,
    padding: spacing.x3,
    gap: spacing.x2,
    transform: [{ rotate: '-0.8deg' }],
    ...shadow,
  },
  tape: {
    position: 'absolute',
    width: 72,
    height: 20,
    backgroundColor: 'rgba(221, 161, 94, 0.52)',
    top: -8,
    alignSelf: 'center',
    borderRadius: 4,
    transform: [{ rotate: '3deg' }],
    zIndex: 2,
  },
  photoFrame: {
    height: 176,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  photoFrameCompact: {
    height: 118,
  },
  photoImage: {
    width: '100%',
    height: '100%',
  },
  photoCornerActions: {
    position: 'absolute',
    top: 10,
    right: 10,
  },
  removePhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(22, 20, 18, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  removePhotoText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  photoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.x4,
  },
  moodOrbit: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoPlaceholderTitle: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
  },
  photoPlaceholderSub: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  polaroidCopy: {
    flex: 1,
    gap: 6,
    paddingHorizontal: spacing.x1,
  },
  polaroidMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  polaroidMoodBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(130, 108, 86, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  polaroidMoodText: {
    color: colors.diaryInk,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '700',
  },
  charCount: {
    color: colors.diaryInkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  polaroidInput: {
    flex: 1,
    minHeight: 56,
    textAlignVertical: 'top',
    color: colors.diaryInk,
    fontFamily: fonts.display,
    fontSize: 16,
    lineHeight: 23,
    fontWeight: '600',
    paddingVertical: 4,
  },
  signatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  signatureText: {
    color: colors.diaryInkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  photoError: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
  },
  moodStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
    columnGap: 4,
  },
  moodChip: {
    width: '15.2%',
    alignItems: 'center',
    gap: 3,
    paddingVertical: 5,
    borderRadius: radius.medium,
    backgroundColor: colors.glassSurface,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  moodChipSelected: {
    borderColor: colors.amber,
    backgroundColor: colors.amberSoft,
  },
  moodIconBox: {
    width: 34,
    height: 34,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moodChipLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  moodChipLabelSelected: {
    color: colors.amberAccentText,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
});
