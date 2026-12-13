import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  accountErrorMessage,
  isValidEmailCode,
  validateNewPassword,
} from '@/auth/account';
import { useAuth } from '@/auth/AuthContext';
import {
  ConfirmDialog,
  PageHeader,
  PrimaryButton,
  Screen,
  SectionTitle,
  useSharedStyles,
} from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { fonts, spacing, ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export default function AccountScreen() {
  const auth = useAuth();
  const { colors: themeColors } = useTheme();
  const shared = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const [code, setCode] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const verified = auth.user?.email_verified === true;

  async function run(action: () => Promise<void>, success: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(success);
    } catch (e) {
      setError(accountErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen silkBackdrop>
      <PageHeader title="账号与安全" subtitle={auth.user?.email ?? ''} />
      {message ? <Text style={styles.success}>{message}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <SectionTitle title="邮箱验证" />
      <GlassCard variant="secondary" level={1} style={styles.card}>
        <Text style={styles.body}>
          {verified
            ? '邮箱已验证，忘记密码时可以找回账号。'
            : '邮箱还没验证。不影响使用，但验证后忘记密码才能找回。'}
        </Text>
        {!verified ? (
          <>
            <TextInput
              accessibilityLabel="邮箱验证码"
              keyboardType="number-pad"
              maxLength={6}
              onChangeText={setCode}
              placeholder="6 位验证码"
              placeholderTextColor={themeColors.inkSoft}
              style={shared.input}
              value={code}
            />
            <PrimaryButton
              disabled={busy || !isValidEmailCode(code)}
              label="确认验证"
              onPress={() =>
                void run(() => auth.confirmEmailVerification(code), '邮箱验证成功')
              }
            />
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void run(() => auth.resendEmailVerification(), '验证码已发送，请查看邮箱')
              }
            >
              <Text style={styles.link}>重新发送验证码</Text>
            </Pressable>
          </>
        ) : null}
      </GlassCard>

      <SectionTitle title="修改密码" />
      <GlassCard variant="secondary" level={1} style={styles.card}>
        <Text style={styles.body}>改密后其他设备的登录状态会失效。</Text>
        <TextInput
          accessibilityLabel="当前密码"
          autoCapitalize="none"
          autoComplete="current-password"
          onChangeText={setCurrentPassword}
          placeholder="当前密码"
          placeholderTextColor={themeColors.inkSoft}
          secureTextEntry
          style={shared.input}
          value={currentPassword}
        />
        <TextInput
          accessibilityLabel="新密码"
          autoCapitalize="none"
          autoComplete="new-password"
          onChangeText={setNewPassword}
          placeholder="新密码（至少 8 位）"
          placeholderTextColor={themeColors.inkSoft}
          secureTextEntry
          style={shared.input}
          value={newPassword}
        />
        <TextInput
          accessibilityLabel="确认新密码"
          autoCapitalize="none"
          autoComplete="new-password"
          onChangeText={setConfirmation}
          placeholder="再次输入新密码"
          placeholderTextColor={themeColors.inkSoft}
          secureTextEntry
          style={shared.input}
          value={confirmation}
        />
        <PrimaryButton
          disabled={busy || !currentPassword}
          label="确认修改"
          onPress={() => {
            const invalid = validateNewPassword(newPassword, confirmation);
            if (invalid) {
              setError(invalid);
              return;
            }
            void run(async () => {
              await auth.changePassword(currentPassword, newPassword);
              setCurrentPassword('');
              setNewPassword('');
              setConfirmation('');
            }, '密码已修改');
          }}
        />
      </GlassCard>

      <SectionTitle title="注销账号" />
      <GlassCard variant="secondary" level={1} style={styles.card}>
        <Text style={styles.body}>
          注销后私密日记、私密倾诉和麦麦私聊会立即删除；与伴侣的绑定会解除，
          共享记录按解绑规则保留 30 天后删除。邮箱 30 天内不能重新注册。此操作不可恢复。
        </Text>
        <TextInput
          accessibilityLabel="注销确认密码"
          autoCapitalize="none"
          autoComplete="current-password"
          onChangeText={setDeletePassword}
          placeholder="输入密码确认注销"
          placeholderTextColor={themeColors.inkSoft}
          secureTextEntry
          style={shared.input}
          value={deletePassword}
        />
        <Pressable
          accessibilityLabel="注销账号"
          accessibilityRole="button"
          disabled={busy || !deletePassword}
          onPress={() => setConfirmDelete(true)}
          style={({ pressed }) => [styles.dangerButton, pressed && styles.pressed]}
        >
          <Text style={styles.dangerText}>注销账号</Text>
        </Pressable>
      </GlassCard>
      <View style={styles.spacer} />

      <ConfirmDialog
        visible={confirmDelete}
        title="确定注销账号？"
        body="私密数据会立即删除，绑定会解除，邮箱 30 天内不能重新注册。此操作不可恢复。"
        confirmLabel="确认注销"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          void run(async () => {
            await auth.deleteAccount(deletePassword);
            router.replace('/login');
          }, '账号已注销');
        }}
      />
    </Screen>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    card: { gap: spacing.x3, padding: spacing.x4, marginBottom: spacing.x4 },
    body: { color: themeColors.inkSoft, fontFamily: fonts.body, ...typeScale.body },
    success: { color: themeColors.lavenderDark, fontFamily: fonts.body, fontSize: 13 },
    error: { color: themeColors.danger, fontFamily: fonts.body, fontSize: 13 },
    link: {
      color: themeColors.lavenderDark,
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '700',
      textAlign: 'center',
    },
    dangerButton: {
      alignItems: 'center',
      borderColor: themeColors.danger,
      borderRadius: 999,
      borderWidth: 1,
      paddingVertical: spacing.x3,
    },
    dangerText: { color: themeColors.danger, fontFamily: fonts.body, fontWeight: '700' },
    pressed: { opacity: 0.78 },
    spacer: { height: spacing.x6 },
  });
}
