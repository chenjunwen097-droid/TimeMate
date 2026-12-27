import { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { useRouter } from 'expo-router';
import {
  authErrorMessage,
  BACKEND_NOT_CONFIGURED_MESSAGE,
  getConfiguredAuthClient,
} from '../../src/auth/authClient';
import {
  isValidEmail,
  isValidPassword,
  isValidVerificationCode,
} from '../../src/auth/authValidation';
import { GhostButton, PrimaryButton, SecondaryButton } from '../../src/components';
import { AuthForm } from '../../src/components/identity/IdentityLayout';
import { IdentityField } from '../../src/components/identity/IdentityField';
import { useThemeMode, useThemeTokens } from '../../src/theme';

export default function ForgotPasswordScreen() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const { width, fontScale } = useWindowDimensions();
  const stackCode = light && width / fontScale < 300;
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const redirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setTimeout(() => {
      setCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec]);

  const handleSendCode = async () => {
    if (!isValidEmail(email)) {
      setError('请先输入有效的邮箱地址');
      return;
    }
    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    try {
      await client.forgotPassword(email.trim());
      setCooldownSec(60);
      setSuccessMsg('如果该邮箱已注册，验证码已发送（15 分钟内有效）');
    } catch (err) {
      setError(authErrorMessage(err));
    }
  };

  const handleReset = async () => {
    if (!isValidEmail(email)) {
      setError('请输入有效的邮箱地址');
      return;
    }
    if (!isValidVerificationCode(code)) {
      setError('请输入 6 位数字验证码');
      return;
    }
    if (!isValidPassword(newPassword)) {
      setError('新密码至少需要 8 位字符');
      return;
    }
    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    try {
      await client.resetPassword(email.trim(), code.trim(), newPassword);
    } catch (err) {
      setError(authErrorMessage(err));
      return;
    }
    setSuccessMsg('密码已重置，请使用新密码登录');
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
    }
    redirectTimerRef.current = setTimeout(() => {
      router.replace('/(auth)/login' as never);
    }, 500);
  };

  return (
    <AuthForm
      title="找回密码"
      subtitle="验证邮箱后即可重置登录密码"
      art="mamai"
      footer={
        <GhostButton label="返回" color={tokens.textSecondary} onPress={() => router.back()} />
      }
    >
      <Text style={[styles.label, { color: tokens.textSecondary }]}>邮箱</Text>
      <IdentityField
        value={email}
        onChangeText={setEmail}
        placeholder="you@example.com"
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <Text style={[styles.label, { color: tokens.textSecondary }]}>6 位验证码</Text>
      <View style={[styles.codeRow, stackCode && styles.stackCode]}>
        <IdentityField
          value={code}
          onChangeText={setCode}
          placeholder="6 位数字"
          keyboardType="number-pad"
          maxLength={6}
          style={!stackCode && [styles.codeInput, light && styles.shrinkCode]}
        />
        <SecondaryButton
          compact
          height={light ? 48 : undefined}
          label={cooldownSec > 0 ? `${cooldownSec}s` : '发送验证码'}
          onPress={handleSendCode}
          disabled={cooldownSec > 0}
        />
      </View>

      <Text style={[styles.label, { color: tokens.textSecondary }]}>新密码</Text>
      <IdentityField
        value={newPassword}
        onChangeText={setNewPassword}
        placeholder="至少 8 位新密码"
        secureTextEntry
      />

      {error ? <Text style={[styles.error, { color: tokens.danger }]}>{error}</Text> : null}
      {successMsg ? (
        <Text style={[styles.success, { color: tokens.textAccent }]}>{successMsg}</Text>
      ) : null}

      <PrimaryButton label="重置密码" onPress={handleReset} />
    </AuthForm>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '500' },
  codeRow: { flexDirection: 'row', gap: 10 },
  codeInput: { flex: 1 },
  stackCode: { flexDirection: 'column' },
  shrinkCode: { minWidth: 0 },
  error: { fontSize: 13 },
  success: { fontSize: 13 },
});
