import { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  authErrorMessage,
  BACKEND_NOT_CONFIGURED_MESSAGE,
  getConfiguredAuthClient,
  relationshipToCoupleInfo,
} from '../../src/auth/authClient';
import { isValidEmail, isValidPassword, sanitizeNextPath } from '../../src/auth/authValidation';
import { GhostButton, PrimaryButton } from '../../src/components';
import {
  PRIVACY_TERMS_TITLE,
  PrivacyConsentRow,
} from '../../src/components/PrivacyConsentModal';
import { useAuth } from '../../src/providers';
import { AuthForm } from '../../src/components/identity/IdentityLayout';
import { IdentityField } from '../../src/components/identity/IdentityField';
import { useThemeTokens } from '../../src/theme';

export default function LoginScreen() {
  const tokens = useThemeTokens();
  const router = useRouter();
  const { signIn } = useAuth();
  const { next } = useLocalSearchParams<{ next?: string | string[] }>();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const safeNext = sanitizeNextPath(next);

  const handleLogin = async () => {
    const trimmedEmail = email.trim();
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
      const session = await client.login(trimmedEmail, password);
      await client.persistSession(session);
      const me = await client.me();
      // Preserve the user's explicit toggle choices on sign-in (never silently
      // re-enable guard or vocal emotion after they turned them off).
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

  return (
    <AuthForm
      title="回到 TimeMate"
      subtitle="在意彼此，也照顾自己"
      art="couple"
      footer={
        <GhostButton
          label="暂不登录，返回体验"
          color={tokens.textSecondary}
          onPress={() => router.replace('/(tabs)' as never)}
        />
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

      <Text style={[styles.label, { color: tokens.textSecondary }]}>密码</Text>
      <IdentityField
        value={password}
        onChangeText={setPassword}
        placeholder="至少 8 位密码"
        secureTextEntry
      />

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
        label={submitting ? '登录中...' : '登录'}
        onPress={handleLogin}
        disabled={submitting}
      />

      <View style={styles.linkRow}>
        <GhostButton
          label="忘记密码？"
          onPress={() => router.push('/(auth)/forgot-password' as never)}
        />
        <GhostButton
          label="注册新账号"
          onPress={() =>
            router.push(
              (safeNext
                ? `/(auth)/register?next=${encodeURIComponent(safeNext)}`
                : '/(auth)/register') as never,
            )
          }
        />
      </View>
    </AuthForm>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 13, fontWeight: '500' },
  error: { fontSize: 13 },
  linkRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
});
