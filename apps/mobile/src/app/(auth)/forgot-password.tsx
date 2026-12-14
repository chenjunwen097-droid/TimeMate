import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import {
  accountErrorMessage,
  isValidEmailCode,
  validateNewPassword,
} from '@/auth/account';
import { authApi } from '@/auth/authClient';
import { PageHeader, PrimaryButton, Screen, useSharedStyles } from '@/components/AppChrome';
import { GlassCard } from '@/components/ui/GlassCard';
import { fonts, spacing, ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export default function ForgotPasswordScreen() {
  const { colors: themeColors } = useTheme();
  const params = useLocalSearchParams<{ next?: string }>();
  const loginPath =
    typeof params.next === 'string'
      ? `/login?next=${encodeURIComponent(params.next)}`
      : '/login';
  const shared = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const [step, setStep] = useState<'email' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // 防枚举：无论邮箱是否注册，服务端响应一致，这里也统一提示。
      await authApi.forgotPassword(email.trim());
      setStep('reset');
    } catch (e) {
      setError(accountErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (busy) return;
    if (!isValidEmailCode(code)) {
      setError('请输入邮件里的 6 位验证码');
      return;
    }
    const invalid = validateNewPassword(password, confirmation);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await authApi.resetPassword(email.trim(), code.trim(), password);
      setStep('done');
    } catch (e) {
      setError(accountErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen silkBackdrop>
      <PageHeader title="找回密码" onBack={() => router.replace(loginPath as never)} />
      <GlassCard variant="primary" level={2} style={styles.card}>
        {step === 'email' ? (
          <>
            <Text style={styles.body}>
              输入注册邮箱，我们会发送 6 位验证码（30 分钟内有效）。
            </Text>
            <Text style={styles.label}>邮箱</Text>
            <TextInput
              accessibilityLabel="邮箱"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              keyboardType="email-address"
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor={themeColors.inkSoft}
              style={shared.input}
              value={email}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <PrimaryButton
              disabled={busy || !email.trim()}
              label={busy ? '发送中…' : '发送验证码'}
              onPress={() => void sendCode()}
            />
          </>
        ) : step === 'reset' ? (
          <>
            <Text style={styles.body}>
              如果该邮箱已注册，验证码已发送。填入验证码并设置新密码，旧登录状态会失效。
            </Text>
            <Text style={styles.label}>6 位验证码</Text>
            <TextInput
              accessibilityLabel="验证码"
              autoCapitalize="none"
              keyboardType="number-pad"
              maxLength={6}
              onChangeText={setCode}
              placeholder="123456"
              placeholderTextColor={themeColors.inkSoft}
              style={shared.input}
              value={code}
            />
            <Text style={styles.label}>新密码（至少 8 位）</Text>
            <TextInput
              accessibilityLabel="新密码"
              autoCapitalize="none"
              autoComplete="new-password"
              onChangeText={setPassword}
              secureTextEntry
              style={shared.input}
              value={password}
            />
            <Text style={styles.label}>再次输入新密码</Text>
            <TextInput
              accessibilityLabel="确认新密码"
              autoCapitalize="none"
              autoComplete="new-password"
              onChangeText={setConfirmation}
              secureTextEntry
              style={shared.input}
              value={confirmation}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <PrimaryButton
              disabled={busy}
              label={busy ? '请稍候…' : '重置密码'}
              onPress={() => void reset()}
            />
            <Pressable accessibilityRole="button" onPress={() => void sendCode()}>
              <Text style={styles.link}>没收到？重新发送</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text style={styles.body}>密码已重置，请用新密码登录。</Text>
            <PrimaryButton label="去登录" onPress={() => router.replace(loginPath as never)} />
          </>
        )}
      </GlassCard>
      <View style={styles.spacer} />
    </Screen>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    card: { gap: spacing.x3, padding: spacing.x4 },
    body: { color: themeColors.inkSoft, fontFamily: fonts.body, ...typeScale.body },
    label: {
      color: themeColors.ink,
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '700',
    },
    error: { color: themeColors.danger, fontFamily: fonts.body, fontSize: 12 },
    link: {
      color: themeColors.lavenderDark,
      fontFamily: fonts.body,
      fontSize: 13,
      fontWeight: '700',
      textAlign: 'center',
    },
    spacer: { height: spacing.x4 },
  });
}
