import { useEffect, useState } from 'react';
import {
  StyleSheet,
  Text,
} from 'react-native';

import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  authErrorMessage,
  BACKEND_NOT_CONFIGURED_MESSAGE,
  getConfiguredAuthClient,
  relationshipToCoupleInfo,
} from '../../src/auth/authClient';
import {
  isValidEmail,
  isValidNickname,
  isValidPassword,
  isValidVerificationCode,
  sanitizeNextPath,
} from '../../src/auth/authValidation';
import { GhostButton, PrimaryButton } from '../../src/components';
import {
  PRIVACY_TERMS_TITLE,
  PrivacyConsentRow,
} from '../../src/components/PrivacyConsentModal';
import { useAuth } from '../../src/providers';
import { AuthForm } from '../../src/components/identity/IdentityLayout';
import { IdentityField } from '../../src/components/identity/IdentityField';
import { useThemeMode, useThemeTokens } from '../../src/theme';

export default function RegisterScreen() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const router = useRouter();
  const { signIn } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string | string[] }>();

  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setTimeout(() => setCooldownSec((v) => Math.max(0, v - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldownSec]);

  const safeNext = sanitizeNextPath(next);

  const handleRegister = async () => {
    const trimmedName = nickname.trim();
    const trimmedEmail = email.trim();
    if (!isValidNickname(trimmedName)) {
      setError('请输入 1–24 字的昵称');
      return;
    }
    if (!isValidEmail(trimmedEmail)) {
      setError('请输入有效的邮箱地址');
      return;
    }
    if (!isValidPassword(password)) {
      setError('密码至少需要 8 位字符');
      return;
    }
    if (!acceptedTerms) {
      setError(`请先阅读并同意${PRIVACY_TERMS_TITLE}`);
      return;
    }

    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (!codeSent) {
        await client.register(trimmedEmail, password, trimmedName);
        setCodeSent(true);
        setCooldownSec(60);
        setNotice('验证码已发送到邮箱，15 分钟内有效。若该邮箱已注册，将不会收到验证码，请直接登录或使用忘记密码。');
        return;
      }
      if (!isValidVerificationCode(code)) {
        setError('请输入邮箱收到的 6 位验证码');
        return;
      }
      const session = await client.verify(trimmedEmail, code.trim());
      await client.persistSession(session);
      const me = await client.me();
      await signIn(
        me.user,
        session.tokens,
        me.relationship ? relationshipToCoupleInfo(me.relationship) : null,
      );
      router.replace((safeNext ?? '/(tabs)') as never);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (cooldownSec > 0 || submitting) return;
    const client = getConfiguredAuthClient();
    if (!client) {
      setError(BACKEND_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await client.register(email.trim(), password, nickname.trim());
      setCooldownSec(60);
      setNotice('验证码已重新发送。若一直收不到，该邮箱可能已注册，请直接登录或使用忘记密码。');
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRestart = () => {
    setCodeSent(false);
    setCode('');
    setError(null);
    setNotice(null);
    setCooldownSec(0);
  };

  return (
    <AuthForm
      title="创建你的账号"
      subtitle={light ? '准备好后，用 6 位邀请码和 TA 配对' : '准备好后，再通过 6 位邀请码和 TA 连结'}
      art="couple"
      footer={
        <GhostButton label="已有账号？返回登录" onPress={() => router.back()} />
      }
    >
      <Text style={[styles.label, { color: tokens.textSecondary }]}>昵称</Text>
      <IdentityField
        value={nickname}
        onChangeText={setNickname}
        editable={!codeSent}
        placeholder="怎么称呼你"
      />

      <Text style={[styles.label, { color: tokens.textSecondary }]}>邮箱</Text>
      <IdentityField
        value={email}
        onChangeText={setEmail}
        editable={!codeSent}
        placeholder="you@example.com"
        autoCapitalize="none"
        keyboardType="email-address"
      />

      <Text style={[styles.label, { color: tokens.textSecondary }]}>密码</Text>
      <IdentityField
        value={password}
        onChangeText={setPassword}
        editable={!codeSent}
        placeholder="至少 8 位密码"
        secureTextEntry
      />

      {codeSent ? (
        <>
          <Text style={[styles.label, { color: tokens.textSecondary }]}>
            邮箱验证码（15 分钟内有效）
          </Text>
          <IdentityField
            value={code}
            onChangeText={setCode}
            placeholder="6 位数字验证码"
            keyboardType="number-pad"
            maxLength={6}
          />
        </>
      ) : null}

      {notice ? (
        <Text style={[styles.notice, { color: tokens.textSecondary }]}>{notice}</Text>
      ) : null}
      {codeSent ? (
        <>
          <GhostButton
            align="flex-start"
            label={cooldownSec > 0 ? `重新发送验证码（${cooldownSec}s）` : '重新发送验证码'}
            onPress={() => void handleResend()}
            disabled={cooldownSec > 0 || submitting}
          />
          <GhostButton
            align="flex-start"
            label="邮箱填错了？换邮箱重新填写"
            color={tokens.textSecondary}
            onPress={handleRestart}
          />
          <GhostButton
            align="flex-start"
            label="已注册但忘了密码？去找回密码"
            color={tokens.textSecondary}
            onPress={() => router.replace('/(auth)/forgot-password' as never)}
          />
        </>
      ) : null}
      <PrivacyConsentRow
        accepted={acceptedTerms}
        onToggle={(next) => {
          setAcceptedTerms(next);
          if (next && error?.includes(PRIVACY_TERMS_TITLE)) setError(null);
        }}
        disabled={submitting}
      />

      {error ? <Text style={[styles.error, { color: tokens.danger }]}>{error}</Text> : null}

      <PrimaryButton
        label={submitting ? '处理中...' : codeSent ? '验证并登录' : '发送验证码'}
        onPress={handleRegister}
        disabled={submitting}
      />
    </AuthForm>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '500' },
  error: { fontSize: 13 },
  notice: { fontSize: 13, lineHeight: 19 },
});
