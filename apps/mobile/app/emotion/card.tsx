import { useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import * as ImagePicker from 'expo-image-picker';

import { useRouter } from 'expo-router';
import { EMOTION_KEYS, type EmotionKey } from '../../src/assets/placeholderSpec';
import { getProfileAvatarLetter, getProfileDisplayName } from '../../src/auth/authValidation';
import { ArrowRight, Camera, ChevronLeft, ImagePlus } from 'lucide-react-native';
import {
  DangerButton,
  IconButton,
  LocalDemoBanner,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../src/components';
import {
  StatusCardAuthorAvatar,
  StatusCardEmotionIcon,
} from '../../src/components/StatusCardVisuals';
import { useAuth, useStatusCards } from '../../src/providers';
import {
  EMOTION_LABELS,
  EMOTION_TINTS,
  STATUS_CARD_MAX_NOTE_LENGTH,
  validateStatusCardNote,
} from '../../src/state/statusCard';
import { useThemeMode, useThemeTokens } from '../../src/theme';
import { getHomeMood } from '../../src/theme/homeArtifact';
import { pearl } from '../../src/theme/pearl';

export default function StatusCardEditorScreen() {
  const mode = useThemeMode();
  const isDark = mode === 'dark';
  const { width, fontScale } = useWindowDimensions();
  // Leave room for both glyphs and the selected border at large text sizes.
  const wideCells = !isDark && width < 380 && fontScale > 1.5;
  const tokens = useThemeTokens();
  const router = useRouter();
  const { user, tier, requestAccess } = useAuth();
  const { draft, setDraft } = useStatusCards();

  const [emotion, setEmotion] = useState<EmotionKey>(draft?.emotion ?? 'cozy');
  const [note, setNote] = useState(draft?.note ?? '');
  const [photoUrl, setPhotoUrl] = useState<string | null>(draft?.photoUrl ?? null);
  const [showPhotoChoices, setShowPhotoChoices] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedTint = EMOTION_TINTS[emotion];
  const authorLabel = tier === 'guest' ? '你' : getProfileDisplayName(user);
  const authorGlyph = tier === 'guest' ? '☺' : getProfileAvatarLetter(user);

  const tapeBg = isDark ? 'rgba(244,196,130,0.34)' : 'rgba(249,204,138,0.65)';
  const tileBg = isDark ? 'rgba(42,30,20,0.82)' : 'rgba(255,252,246,0.94)';
  const tileBorder = isDark ? 'rgba(243,211,156,0.14)' : '#FFFFFF';
  const mood = getHomeMood(emotion);
  const pillTagBg = isDark ? 'rgba(255,244,224,0.10)' : mood.bg;
  const primaryInk = isDark ? '#FFF9EE' : tokens.textPrimary;
  const mutedInk = isDark ? 'rgba(228,212,199,0.72)' : tokens.textSecondary;
  const placeholderInk = isDark ? 'rgba(228,212,199,0.44)' : '#786355';

  const handlePhotoSlotPress = () => {
    const decision = requestAccess('status_card_photo', '/emotion/card');
    if (decision.outcome !== 'allow') {
      return;
    }
    setShowPhotoChoices((prev) => !prev);
  };

  const handlePickPhoto = async (source: 'library' | 'camera') => {
    const decision = requestAccess('status_card_photo', '/emotion/card');
    if (decision.outcome !== 'allow') {
      return;
    }
    setShowPhotoChoices(false);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setError('需要相机权限才能拍照');
          return;
        }
        const result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.85,
        });
        if (!result.canceled && result.assets[0]?.uri) {
          setPhotoUrl(result.assets[0].uri);
        }
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (!result.canceled && result.assets[0]?.uri) {
        setPhotoUrl(result.assets[0].uri);
      }
    } catch {
      setError('选择照片失败，请稍后再试');
    }
  };

  const isDirty =
    emotion !== (draft?.emotion ?? 'cozy') ||
    note !== (draft?.note ?? '') ||
    photoUrl !== (draft?.photoUrl ?? null);

  const handleExit = () => {
    if (!isDirty) {
      router.back();
      return;
    }
    Alert.alert('保留当前内容？', '这张状态卡还没有发送。', [
      {
        text: '不保留',
        style: 'destructive',
        onPress: () => {
          setDraft(null);
          router.back();
        },
      },
      {
        text: '保留当前内容',
        onPress: () => {
          setDraft({ emotion, note: note.trim(), photoUrl });
          router.back();
        },
      },
      { text: '继续编辑', style: 'cancel' },
    ]);
  };

  const handlePreview = () => {
    const validation = validateStatusCardNote(note);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }
    setError(null);
    setDraft({
      emotion,
      note: note.trim(),
      photoUrl,
    });
    router.push('/emotion/card-preview' as never);
  };

  return (
    <Screen safeAreaBottom>
      <KeyboardAwareScrollView
        contentContainerStyle={[styles.scroll, !isDark && styles.lightScroll]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Navigation Bar */}
        <View style={styles.header}>
          <IconButton
            icon={ChevronLeft}
            label="返回"
            onPress={handleExit}
            style={isDark ? { backgroundColor: 'rgba(46,34,24,0.88)', borderColor: tileBorder, borderRadius: 12 } : pearl.back}
          />
          <Text style={[styles.headerTitle, { color: primaryInk }]}>状态卡片</Text>
          <View style={styles.headerSpacer} />
        </View>

        <LocalDemoBanner subject="状态卡" />

        {/* Taped Tilted Polaroid Card */}
        <View style={styles.polaroidStage}>
          <View
            pointerEvents="none"
            style={[styles.tape, { backgroundColor: tapeBg }]}
          />
          <View
            style={[
              styles.polaroidShadow,
              isDark ? { shadowColor: tokens.shadowColor } : pearl.paperShadow,
            ]}
          >
            <View
              style={[
                styles.polaroidCard,
                isDark ? { backgroundColor: '#2B2017', borderColor: 'rgba(243,211,156,0.18)' } : pearl.paper,
              ]}
            >
              {/* Photo Slot */}
              <Pressable
                onPress={handlePhotoSlotPress}
                accessibilityRole="button"
                accessibilityLabel="轻点添一张此刻照片"
                style={[
                  styles.photoSlot,
                  !isDark && pearl.photo,
                  !isDark && !photoUrl ? styles.emptySlot : styles.photoFrame,
                  { backgroundColor: isDark ? '#382A1E' : mood.bg },
                ]}
              >
                {photoUrl ? (
                  <>
                    <Image source={{ uri: photoUrl }} style={styles.photoPreview} />
                    <View style={styles.photoReplacePill}>
                      <Text style={styles.photoReplaceText}>更换照片</Text>
                    </View>
                  </>
                ) : (
                  <View style={styles.photoEmptyContent}>
                    <View
                      style={[
                        styles.photoEmotionHalo,
                        isDark ? { backgroundColor: selectedTint.darkBg } : pearl.halo,
                      ]}
                    >
                      <StatusCardEmotionIcon
                        key={emotion}
                        emotion={emotion}
                        size={isDark ? 44 : 54}
                        accessibilityLabel={`${EMOTION_LABELS[emotion]}情绪插画`}
                      />
                    </View>
                    <Text style={[styles.photoTitle, { color: primaryInk }]}>
                      轻点添一张此刻照片（可选）
                    </Text>
                    <Text style={[styles.photoHint, { color: mutedInk }]}>
                      不传照片也会保留这枚心情光影
                    </Text>
                  </View>
                )}
              </Pressable>

              {showPhotoChoices ? (
                <View style={[styles.photoChoiceRow, !isDark && styles.flexWrap]}>
                  <SecondaryButton
                    compact
                    label="拍照"
                    icon={Camera}
                    onPress={() => void handlePickPhoto('camera')}
                  />
                  <SecondaryButton
                    compact
                    label="从相册选图"
                    icon={ImagePlus}
                    onPress={() => void handlePickPhoto('library')}
                  />
                  {photoUrl ? (
                    <DangerButton
                      compact
                      label="移除"
                      onPress={() => {
                        setPhotoUrl(null);
                        setShowPhotoChoices(false);
                      }}
                    />
                  ) : null}
                </View>
              ) : null}

              {/* Tag Pill + Character Counter */}
              <View style={styles.metaRow}>
                <View style={[styles.emotionTagPill, { backgroundColor: pillTagBg }]}>
                  <StatusCardEmotionIcon
                    key={emotion}
                    emotion={emotion}
                    size={18}
                    accessibilityLabel={`${EMOTION_LABELS[emotion]}情绪插画`}
                  />
                  <Text style={[styles.emotionTagLabel, { color: isDark ? primaryInk : mood.fg }]}>
                    {EMOTION_LABELS[emotion]}
                  </Text>
                </View>
                <Text style={[styles.counter, { color: mutedInk }]}>
                  {note.length}/{STATUS_CARD_MAX_NOTE_LENGTH}
                </Text>
              </View>

              {/* Generous Polaroid Writing Area */}
              <TextInput
                value={note}
                onChangeText={(next) => {
                  setNote(next);
                  if (error) setError(null);
                }}
                placeholder="点击这里，在相纸下方写给 TA 的话..."
                placeholderTextColor={placeholderInk}
                multiline
                maxLength={STATUS_CARD_MAX_NOTE_LENGTH}
                style={[styles.noteInput, !isDark && styles.pearlNote, { color: primaryInk }]}
              />

              {error ? <Text style={[styles.error, { color: tokens.danger }]}>{error}</Text> : null}

              {/* Bottom Signature Line */}
              <View style={[styles.authorRow, !isDark && pearl.signature]}>
                <StatusCardAuthorAvatar
                  avatarUrl={tier === 'guest' ? null : user?.avatarUrl}
                  fallbackGlyph={authorGlyph}
                  size={24}
                  backgroundColor={isDark ? '#F3D39C' : '#261C14'}
                  foregroundColor={isDark ? '#261C14' : '#F3D39C'}
                  accessibilityLabel={`${authorLabel}的头像`}
                />
                <Text style={[styles.authorText, !isDark && styles.lightAuthor, { color: mutedInk }]}>
                  来自 {authorLabel}
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* 6×2 by default, 4×3 for large labels on narrow phones. */}
        <View style={styles.grid}>
          {EMOTION_KEYS.map((key) => {
            const selected = key === emotion;
            const tint = EMOTION_TINTS[key];
            return (
              <Pressable
                key={key}
                onPress={() => setEmotion(key)}
                accessibilityRole="button"
                aria-pressed={selected}
                accessibilityState={{ selected }}
                accessibilityLabel={EMOTION_LABELS[key]}
                style={[
                  styles.emotionCell,
                  !isDark && styles.pearlCell,
                  wideCells && styles.wideCell,
                  {
                    backgroundColor: selected
                      ? isDark
                        ? tint.darkBg
                        : getHomeMood(key).bg
                      : tileBg,
                    borderColor: selected ? tint.accent : tileBorder,
                  },
                  selected && styles.emotionCellSelected,
                ]}
              >
                <View
                  style={[
                    styles.gridIconCircle,
                    { backgroundColor: isDark ? tint.darkBg : tint.lightBg },
                  ]}
                >
                  <StatusCardEmotionIcon
                    emotion={key}
                    size={30}
                    accessibilityLabel={`${EMOTION_LABELS[key]}情绪插画`}
                  />
                </View>
                <Text
                  style={[
                    styles.emotionLabel,
                    {
                      color: selected ? primaryInk : mutedInk,
                      fontWeight: selected ? '700' : '500',
                    },
                  ]}
                >
                  {EMOTION_LABELS[key]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Bottom Primary CTA */}
        <PrimaryButton
          label="预览我的状态"
          icon={ArrowRight}
          onPress={handlePreview}
        />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flexWrap: { flexWrap: 'wrap' },
  pearlNote: { minHeight: 118, fontSize: 15, lineHeight: 23 },
  wideCell: { width: '23.5%' },
  pearlCell: {
    shadowColor: '#A77A63', shadowOpacity: 0.14, shadowRadius: 5,
    shadowOffset: { width: 0, height: 3 }, elevation: 2,
  },
  lightScroll: { width: '100%', maxWidth: 636, alignSelf: 'center' },
  scroll: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 32,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  headerSpacer: {
    width: 38,
    height: 38,
  },
  polaroidStage: {
    paddingTop: 12,
    alignItems: 'stretch',
  },
  tape: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    width: 82,
    height: 22,
    borderRadius: 3,
    zIndex: 10,
    transform: [{ rotate: '2deg' }],
  },
  polaroidShadow: {
    shadowOpacity: 0.14,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
    transform: [{ rotate: '-1.4deg' }],
  },
  polaroidCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 14,
    paddingBottom: 16,
    gap: 12,
  },
  emptySlot: { minHeight: 176, paddingVertical: 12 },
  photoFrame: { height: 176 },
  photoSlot: {
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  photoPreview: {
    width: '100%',
    height: '100%',
  },
  photoReplacePill: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    backgroundColor: 'rgba(28,18,10,0.62)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  photoReplaceText: {
    color: '#FFF9EE',
    fontSize: 11,
    fontWeight: '600',
  },
  photoEmptyContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  photoEmotionHalo: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  photoTitle: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  photoHint: {
    fontSize: 12,
    textAlign: 'center',
  },
  photoChoiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  emotionTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  emotionTagLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  counter: {
    fontSize: 12,
    fontWeight: '500',
  },
  noteInput: {
    minHeight: 168,
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: 'top',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  error: {
    fontSize: 12,
    paddingHorizontal: 4,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 2,
    paddingTop: 4,
  },
  lightAuthor: { flexShrink: 1, minWidth: 0 },
  authorText: {
    fontSize: 12,
    fontWeight: '500',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    marginTop: 2,
  },
  emotionCell: {
    width: '15.4%',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 2,
    borderRadius: 15,
    borderWidth: 1,
    gap: 5,
  },
  emotionCellSelected: {
    borderWidth: 1.5,
  },
  gridIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emotionLabel: {
    fontSize: 11,
  },
});
