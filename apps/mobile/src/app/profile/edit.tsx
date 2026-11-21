import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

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
  const { user, updateProfile } = useAuth();
  const insets = useSafeAreaInsets();
  const [nickname, setNickname] = useState(user?.nickname ?? '');
  const [avatarKey, setAvatarKey] = useState<AvatarKey>(
    user?.avatar_key ?? 'lavender',
  );
  const [gender, setGender] = useState<Gender | null>(user?.gender ?? null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const trimmed = nickname.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    setError(null);
    try {
      await updateProfile({
        nickname: trimmed,
        avatar_key: avatarKey,
        gender,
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
        <UserAvatar avatarKey={avatarKey} size={56} />
        <View style={styles.previewCopy}>
          <Text style={styles.previewName}>{nickname.trim() || '你的昵称'}</Text>
          <Text style={styles.previewHint}>选择一种属于你的头像样式</Text>
        </View>
      </View>

      <SectionTitle title="头像" hint="当前版本使用固定头像样式" />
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
              <UserAvatar avatarKey={option.key} size={40} />
              <Text style={styles.avatarLabel}>{option.label}</Text>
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
        placeholderTextColor="rgba(102,99,126,0.52)"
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
        disabled={!nickname.trim() || saving}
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
  },
  preview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
    padding: spacing.x3,
    borderRadius: radius.large,
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  previewCopy: {
    flex: 1,
    gap: 3,
  },
  previewName: {
    color: colors.ink,
    fontFamily: fonts.display,
    ...typeScale.title,
  },
  previewHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.small,
  },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  avatarOption: {
    width: '31.5%',
    minHeight: 68,
    paddingVertical: spacing.x2,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x1,
    backgroundColor: 'rgba(255,255,255,0.56)',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  avatarOptionSelected: {
    borderColor: 'rgba(99,101,202,0.36)',
    backgroundColor: 'rgba(241,239,255,0.9)',
  },
  avatarLabel: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 10,
  },
  genderGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.x2,
  },
  genderOption: {
    minHeight: 40,
    borderRadius: 20,
    paddingHorizontal: spacing.x4,
    backgroundColor: 'rgba(255,255,255,0.62)',
    justifyContent: 'center',
  },
  genderOptionSelected: {
    backgroundColor: colors.lavender,
  },
  genderText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  genderTextSelected: {
    color: colors.white,
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
});
