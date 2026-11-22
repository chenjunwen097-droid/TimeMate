import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { uploadAvatarImage } from '@/api/avatar';
import { useAuth } from '@/auth/AuthContext';
import type { AvatarKey, Gender } from '@/auth/types';
import {
  PageHeader,
  PrimaryButton,
  Screen,
  SectionTitle,
  sharedStyles,
} from '@/components/AppChrome';
import { UserAvatar } from '@/components/UserAvatar';
import { colors, fonts, radius, spacing, typeScale } from '@/theme';

const avatarOptions: { key: AvatarKey; label: string }[] = [
  { key: 'lavender', label: '心情' },
  { key: 'peach', label: '花朵' },
  { key: 'mint', label: '叶子' },
  { key: 'sky', label: '云朵' },
  { key: 'sun', label: '太阳' },
  { key: 'rose', label: '爱心' },
];

const genderOptions: { value: Gender; label: string }[] = [
  { value: 'female', label: '女生' },
  { value: 'male', label: '男生' },
  { value: 'non_binary', label: '非二元' },
  { value: 'prefer_not_to_say', label: '不透露' },
];

export default function ProfileEditScreen() {
  const { user, request, updateProfile } = useAuth();
  const insets = useSafeAreaInsets();
  const [nickname, setNickname] = useState(user?.nickname ?? '');
  const [avatarKey, setAvatarKey] = useState<AvatarKey>(
    user?.avatar_key ?? 'lavender',
  );
  const [avatarObjectKey, setAvatarObjectKey] = useState<string | null | undefined>(
    undefined,
  );
  const [localAvatarUri, setLocalAvatarUri] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [gender, setGender] = useState<Gender | null>(user?.gender ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayedAvatarUrl =
    localAvatarUri ?? (avatarObjectKey === null ? null : user?.avatar_url);
  const hasCustomAvatar = Boolean(displayedAvatarUrl);

  const pickCustomAvatar = async () => {
    if (uploadingAvatar || saving) return;
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('需要相册权限才能上传自定义头像。');
      return;
    }
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setUploadingAvatar(true);
    try {
      const objectKey = await uploadAvatarImage(request, {
        uri: asset.uri,
        contentType: asset.mimeType || 'image/jpeg',
        sizeBytes: asset.fileSize ?? 1,
        fileName: asset.fileName || `avatar-${Date.now()}.jpg`,
      });
      setAvatarObjectKey(objectKey);
      setLocalAvatarUri(asset.uri);
    } catch {
      setError('头像没有上传成功，请检查网络后再试。');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const resetToPresetAvatar = () => {
    setAvatarObjectKey(null);
    setLocalAvatarUri(null);
    setError(null);
  };

  const save = async () => {
    const trimmed = nickname.trim();
    if (!trimmed || saving || uploadingAvatar) return;
    setSaving(true);
    setError(null);
    try {
      await updateProfile({
        nickname: trimmed,
        avatar_key: avatarKey,
        gender,
        ...(avatarObjectKey !== undefined
          ? { avatar_object_key: avatarObjectKey }
          : {}),
      });
      router.back();
    } catch {
      setError('资料暂时没有保存成功，请检查网络后重试。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader title="个人资料" subtitle="这些信息会同步给你和伴侣" />

      <View style={styles.preview}>
        <UserAvatar
          avatarKey={avatarKey}
          avatarUrl={displayedAvatarUrl}
          size={58}
        />
        <View style={styles.previewCopy}>
          <Text style={styles.previewName}>{nickname.trim() || '你的昵称'}</Text>
          <View style={styles.avatarActionRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="从相册上传头像"
              disabled={uploadingAvatar || saving}
              onPress={() => void pickCustomAvatar()}
              style={({ pressed }) => [styles.uploadBtn, pressed && styles.pressed]}
            >
              {uploadingAvatar ? (
                <ActivityIndicator size="small" color={colors.amberOn} />
              ) : (
                <Ionicons name="image-outline" size={14} color={colors.amberOn} />
              )}
              <Text style={styles.uploadBtnText}>
                {uploadingAvatar ? '上传中…' : '相册上传头像'}
              </Text>
            </Pressable>
            {hasCustomAvatar ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="恢复默认图标"
                disabled={uploadingAvatar || saving}
                onPress={resetToPresetAvatar}
                style={({ pressed }) => [styles.resetBtn, pressed && styles.pressed]}
              >
                <Text style={styles.resetBtnText}>恢复默认</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      <SectionTitle
        title="备用图标"
        hint={hasCustomAvatar ? '未加载照片时显示' : '轻点选择专属图标'}
      />
      <View style={styles.avatarGrid}>
        {avatarOptions.map((option) => {
          const selected = option.key === avatarKey;
          return (
            <Pressable
              key={option.key}
              accessibilityLabel={`头像 ${option.key}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setAvatarKey(option.key)}
              style={[
                styles.avatarOption,
                selected && styles.avatarOptionSelected,
              ]}
            >
              <UserAvatar avatarKey={option.key} size={36} />
              <Text
                style={[
                  styles.avatarLabel,
                  selected && styles.avatarLabelSelected,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <SectionTitle title="昵称" hint={`${nickname.length}/20`} />
      <TextInput
        accessibilityLabel="昵称"
        maxLength={20}
        onChangeText={setNickname}
        placeholder="伴侣会看到这个名字"
        placeholderTextColor={colors.inkSoft}
        style={sharedStyles.input}
        value={nickname}
      />

      <SectionTitle title="性别" hint="可选，仅用于资料展示" />
      <View style={styles.genderGrid}>
        {genderOptions.map((option) => {
          const selected = option.value === gender;
          return (
            <Pressable
              key={option.label}
              accessibilityLabel={`性别 ${option.label}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => setGender(option.value)}
              style={[
                styles.genderOption,
                selected && styles.genderOptionSelected,
              ]}
            >
              <Text
                style={[
                  styles.genderText,
                  selected && styles.genderTextSelected,
                ]}
              >
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}

      <PrimaryButton
        disabled={!nickname.trim() || saving || uploadingAvatar}
        label={saving ? '正在保存…' : '保存资料'}
        icon="checkmark-outline"
        onPress={() => void save()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x2,
    justifyContent: 'space-between',
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x3,
    borderRadius: radius.large,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.warmBorder,
  },
  previewCopy: {
    flex: 1,
    gap: 6,
  },
  previewName: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
  },
  avatarActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radius.small,
    backgroundColor: colors.amber,
    paddingHorizontal: spacing.x3,
    minHeight: 32,
  },
  uploadBtnText: {
    color: colors.amberOn,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  resetBtn: {
    borderRadius: radius.small,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    paddingHorizontal: spacing.x3,
    minHeight: 32,
    justifyContent: 'center',
  },
  resetBtnText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  avatarOption: {
    width: '31.5%',
    minHeight: 62,
    paddingVertical: spacing.x1,
    borderRadius: radius.medium,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
  },
  avatarOptionSelected: {
    borderColor: colors.amber,
    backgroundColor: colors.amberSoft,
  },
  avatarLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  avatarLabelSelected: {
    color: colors.amberBright,
    fontWeight: '700',
  },
  genderGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  genderOption: {
    minHeight: 38,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.x4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    justifyContent: 'center',
  },
  genderOptionSelected: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  genderText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  genderTextSelected: {
    color: colors.amberOn,
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
});
