import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { authenticationErrorMessage } from '@/auth/errors';
import { colors, fonts, spacing, typeScale } from '@/theme';

import { PrimaryButton, Screen, sharedStyles } from './AppChrome';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from './keyboardOverlap';

type AuthMode = 'login' | 'register';

export function AuthForm({ mode }: { mode: AuthMode }) {
  const auth = useAuth();
  const insets = useSafeAreaInsets();
  const keyboardMetrics = useKeyboardMetrics();
  const [nickname, setNickname] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isLogin = mode === 'login';
  const keyboardPadding = manualKeyboardPadding(
    Platform.OS,
    keyboardMetrics.visible,
    keyboardMetrics.height,
  );

  async function submit() {
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      if (isLogin) {
        await auth.login(email, password);
      } else {
        await auth.register(nickname, email, password);
      }
    } catch (submissionError) {
      setError(authenticationErrorMessage(submissionError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll={false} bottomInset={false} padded={false} style={styles.screen}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.keyboardView, { paddingBottom: keyboardPadding }]}
      >
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            {
              paddingBottom: keyboardMetrics.visible
                ? spacing.x4
                : composerBottomPadding(insets.bottom),
            },
          ]}
        >
          <View
            style={[
              styles.content,
              keyboardMetrics.visible && styles.contentKeyboardOpen,
            ]}
          >
          <View style={styles.brandRow}>
            <LinearGradient colors={['#8796F2', '#686FD4']} style={styles.brandMark}>
              <Ionicons name="heart" size={19} color={colors.white} />
            </LinearGradient>
            <View>
              <Text style={styles.brandName}>TimeMate</Text>
              <Text style={styles.brandLine}>在意彼此，也照顾自己</Text>
            </View>
          </View>

          <View style={styles.heading}>
            <Text style={styles.title}>{isLogin ? '欢迎回来' : '从一句你好开始'}</Text>
            <Text style={styles.subtitle}>
              {isLogin
                ? '登录后继续保存你们的心情和共同回忆。'
                : '创建账号，把想说的话慢慢留给在意的人。'}
            </Text>
          </View>

          <View style={styles.form}>
            {!isLogin ? (
              <View style={styles.field}>
                <Text style={styles.label}>昵称</Text>
                <TextInput
                  accessibilityLabel="昵称"
                  autoCapitalize="none"
                  autoComplete="name"
                  maxLength={20}
                  onChangeText={setNickname}
                  placeholder="伴侣会看到这个名字"
                  placeholderTextColor="#AAA6BC"
                  style={sharedStyles.input}
                  value={nickname}
                />
              </View>
            ) : null}

            <View style={styles.field}>
              <Text style={styles.label}>邮箱</Text>
              <TextInput
                accessibilityLabel="邮箱"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
                keyboardType="email-address"
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor="#AAA6BC"
                style={sharedStyles.input}
                value={email}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>密码</Text>
              <TextInput
                accessibilityLabel="密码"
                autoCapitalize="none"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                onChangeText={setPassword}
                placeholder="至少 8 个字符"
                placeholderTextColor="#AAA6BC"
                secureTextEntry
                style={sharedStyles.input}
                value={password}
              />
            </View>

            {error ? (
              <Text accessibilityLiveRegion="polite" style={styles.error}>
                {error}
              </Text>
            ) : null}

            <PrimaryButton
              disabled={
                submitting ||
                !email.trim() ||
                !password ||
                (!isLogin && !nickname.trim())
              }
              label={submitting ? '请稍候…' : isLogin ? '登录' : '创建账号'}
              onPress={() => void submit()}
            />
          </View>

          <View style={styles.switchRow}>
            <Text style={styles.switchHint}>
              {isLogin ? '还没有账号？' : '已经有账号？'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(isLogin ? '/register' : '/login')}
            >
              <Text style={styles.switchAction}>{isLogin ? '去注册' : '去登录'}</Text>
            </Pressable>
          </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
  },
  content: {
    flexGrow: 1,
    maxWidth: 430,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x6,
    paddingBottom: spacing.x6,
    justifyContent: 'center',
    gap: spacing.x7,
  },
  contentKeyboardOpen: {
    justifyContent: 'flex-start',
    paddingTop: spacing.x3,
    gap: spacing.x4,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '-5deg' }],
  },
  brandName: {
    color: colors.lavenderDark,
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800',
  },
  brandLine: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  heading: {
    gap: spacing.x2,
  },
  title: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
  },
  subtitle: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    maxWidth: 310,
  },
  form: {
    gap: spacing.x4,
  },
  field: {
    gap: spacing.x2,
  },
  label: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  error: {
    color: colors.danger,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  switchHint: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
  },
  switchAction: {
    color: colors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
});
