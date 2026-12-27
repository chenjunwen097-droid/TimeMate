import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { Camera } from 'lucide-react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import {
  authErrorMessage,
  BACKEND_NOT_CONFIGURED_MESSAGE,
  getConfiguredAuthClient,
} from '../../src/auth/authClient';
import { getProfileAvatarLetter, isValidNickname } from '../../src/auth/authValidation';
import { evaluateRouteAccess } from '../../src/auth/permissions';
import { captureSession } from '../../src/auth/sessionGeneration';
import {
  BackButton,
  GhostButton,
  GlassSurface,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../src/components';
import { useAuth } from '../../src/providers';
import { IdentityField } from '../../src/components/identity/IdentityField';
import { IdentityHeading } from '../../src/components/identity/IdentityLayout';
import { useThemeMode, useThemeTokens } from '../../src/theme';
import { pearl } from '../../src/theme/pearl';

type Gender = 'female' | 'male' | 'other' | null;

const GENDER_OPTIONS: { value: Gender; label: string }[] = [
  { value: 'female', label: '女' },
  { value: 'male', label: '男' },
  { value: 'other', label: '其他' },
  { value: null, label: '不填写' },
];

export default function ProfileEditScreen() {
  const { user } = useAuth();
  return <ProfileEditSession key={user?.id ?? 'guest'} />;
}

function ProfileEditSession() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const FormScroll = light ? KeyboardAwareScrollView : ScrollView;
  const ResetAvatar = light ? GhostButton : SecondaryButton;
  const router = useRouter();
  const { user, tier, requestAccess, updateProfile } = useAuth();
  const [nickname, setNickname] = useState(user?.nickname ?? '');
  const [gender, setGender] = useState<Gender>(user?.gender ?? null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatarUrl ?? null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Echo the stored avatar: avatar_key needs a short-lived presigned URL.
  useEffect(() => {
    if (!user?.avatarKey || avatarUrl) return;
    const client = getConfiguredAuthClient();
    if (!client) return;
    const isCurrent = captureSession();
    let cancelled = false;
    client
      .fetchAvatarUrl()
      .then((url) => {
        if (!cancelled && isCurrent() && url) {
          setAvatarUrl(url);
          updateProfile({ avatarUrl: url });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.avatarKey]);

  const handlePickAvatar = async () => {
    const isCurrent = captureSession();
    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    setNotice(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: [1, 1],
      });
      if (!isCurrent() || result.canceled || !result.assets[0]?.uri) return;
      const uri = result.assets[0].uri;
      setUploading(true);
      const updated = await client.uploadAvatar(uri);
      if (!isCurrent()) return;
      const url = (await client.fetchAvatarUrl().catch(() => null)) ?? uri;
      if (!isCurrent()) return;
      setAvatarUrl(url);
      updateProfile({ avatarUrl: url, avatarKey: updated.user.avatarKey ?? null });
      setNotice('头像已上传。');
    } catch (err) {
      if (isCurrent()) setError(authErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveAvatar = async () => {
    const isCurrent = captureSession();
    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    setUploading(true);
    try {
      await client.updateProfile({ avatarKey: null });
      if (!isCurrent()) return;
      setAvatarUrl(null);
      updateProfile({ avatarUrl: null, avatarKey: null });
      setNotice('已恢复默认头像。');
    } catch (err) {
      if (isCurrent()) setError(authErrorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  // Route guard (#64): guest deep-link must not reach profile editing.
  const guard = evaluateRouteAccess(tier, '/profile/edit');
  if (guard && guard.outcome !== 'allow' && guard.outcome !== 'sandbox') {
    return (
      <Screen safeAreaBottom>
        <View style={styles.container}>
          <BackButton onPress={() => router.back()} />
          <IdentityHeading title="编辑个人资料" />
          <Text style={[styles.gateSub, { color: tokens.textSecondary }]}>{guard.message}</Text>
          <PrimaryButton
            label="去登录"
            onPress={() => requestAccess('profile_edit', '/profile/edit')}
          />
        </View>
      </Screen>
    );
  }

  const handleSave = async () => {
    const isCurrent = captureSession();
    const trimmed = nickname.trim();
    if (!isValidNickname(trimmed)) {
      setError('昵称需为 1–24 个字符');
      return;
    }
    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const updated = await client.updateProfile({ nickname: trimmed, gender });
      if (!isCurrent()) return;
      updateProfile({ nickname: updated.user.nickname, gender: updated.user.gender ?? null });
      router.back();
    } catch (err) {
      if (isCurrent()) setError(authErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen safeAreaBottom>
      <FormScroll
        contentContainerStyle={[styles.container, light && styles.lightScroll]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={!light}
      >
        <BackButton onPress={() => router.back()} />

        <IdentityHeading title="编辑个人资料" />

        <GlassSurface level="L2" fillGradient={light ? pearl.blush : undefined} contentStyle={styles.card}>
          <View style={[styles.avatarRow, light && styles.lightAvatarRow]}>
            {avatarUrl ? (
              <Image source={{ uri: avatarUrl }} style={[styles.avatarImage, light && styles.lightAvatar]} />
            ) : (
              <View style={[styles.avatarBadge, { backgroundColor: tokens.tabBarActiveBg }, light && styles.lightAvatar]}>
                <Text style={[styles.avatarLetter, { color: tokens.textAccent }]}>
                  {getProfileAvatarLetter(user)}
                </Text>
              </View>
            )}
            <View style={[styles.avatarActions, light && styles.lightAvatarActions]}>
              <SecondaryButton
                compact
                icon={light ? Camera : undefined}
                label={uploading ? '上传中...' : '上传头像'}
                onPress={() => void handlePickAvatar()}
                disabled={uploading}
              />
              {avatarUrl || user?.avatarKey ? (
                <ResetAvatar
                  compact
                  label="恢复默认"
                  onPress={() => void handleRemoveAvatar()}
                  disabled={uploading}
                />
              ) : null}
            </View>
          </View>

          <Text style={[styles.label, { color: tokens.textSecondary }]}>昵称</Text>
          <IdentityField
            accessibilityLabel="昵称输入框"
            value={nickname}
            onChangeText={setNickname}
            placeholder="输入 1–24 字昵称"
          />

          <Text style={[styles.label, { color: tokens.textSecondary }]}>性别（可选）</Text>
          <View style={styles.genderRow}>
            {GENDER_OPTIONS.map((option) => {
              const selected = gender === option.value;
              return (
                <Pressable
                  key={option.label}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked: selected }}
                  onPress={() => setGender(option.value)}
                  style={[
                    styles.genderChip,
                    {
                      borderColor: selected ? tokens.textAccent : tokens.l1Border,
                      backgroundColor: selected ? tokens.tabBarActiveBg : 'transparent',
                    },
                    light && styles.lightChip,
                    light && selected && styles.selectedChip,
                  ]}
                >
                  <Text
                    style={[
                      styles.genderChipText,
                      { color: selected ? tokens.textAccent : tokens.textSecondary },
                      light && selected && { color: tokens.textPrimary },
                    ]}
                  >
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {notice ? <Text style={[styles.notice, { color: tokens.textAccent }]}>{notice}</Text> : null}
          {error ? <Text style={[styles.error, { color: tokens.danger }]}>{error}</Text> : null}

          <PrimaryButton
            label={saving ? '保存中...' : '保存修改'}
            accessibilityLabel="保存修改"
            onPress={() => void handleSave()}
            disabled={saving}
          />
        </GlassSurface>
      </FormScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lightScroll: { paddingHorizontal: 16, width: '100%', maxWidth: 600, alignSelf: 'center' },
  container: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40, gap: 16 },
  card: { padding: 20, gap: 12 },
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatarImage: { width: 72, height: 72, borderRadius: 36 },
  avatarBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { fontSize: 28, fontWeight: '700' },
  avatarActions: { gap: 8 },
  lightAvatarRow: { paddingBottom: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#E7D7C9' },
  lightAvatar: { borderColor: '#FFFFFF', borderWidth: 1, backgroundColor: '#FFF4E4' },
  lightAvatarActions: { flex: 1, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  label: { fontSize: 13, fontWeight: '500' },
  genderRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  genderChip: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  genderChipText: { fontSize: 13, fontWeight: '600' },
  lightChip: {
    flexGrow: 1, height: 'auto', minHeight: 44, paddingHorizontal: 12, borderRadius: 999,
    borderColor: '#FFFFFF', backgroundColor: 'rgba(255,252,246,0.80)',
  },
  selectedChip: { borderColor: '#F8CA75', backgroundColor: '#FFE8B1' },
  notice: { fontSize: 13, fontWeight: '600' },
  error: { fontSize: 13 },
  gateSub: { fontSize: 14, lineHeight: 21 },
});
