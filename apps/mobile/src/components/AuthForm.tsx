import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuth } from '@/auth/AuthContext';
import { authenticationErrorMessage } from '@/auth/errors';
import { GlassCard } from '@/components/ui/GlassCard';
import { fonts, spacing, ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

import { PrimaryButton, Screen, useSharedStyles } from './AppChrome';
import { TimeMateBrandMark } from './TimeMateBrandMark';
import {
  composerBottomPadding,
  manualKeyboardPadding,
  useKeyboardMetrics,
} from './keyboardOverlap';

type AuthMode = 'login' | 'register';

export function AuthForm({ mode }: { mode: AuthMode }) {
  const auth = useAuth();
  // next 只经白名单校验后作为登录落点；无 next 时回「我的」。
  const params = useLocalSearchParams<{ next?: string }>();
  const nextParam = typeof params.next === 'string' ? params.next : undefined;
  useEffect(() => {
    auth.setPostLoginRedirect?.(nextParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextParam]);
  const withNext = (path: string) =>
    nextParam ? `${path}?next=${encodeURIComponent(nextParam)}` : path;
  const insets = useSafeAreaInsets();
  const { colors: themeColors } = useTheme();
  const themedSharedStyles = useSharedStyles();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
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
    const trimmedEmail = email.trim();
    const atIndex = trimmedEmail.indexOf('@');
    const domainPart = atIndex > 0 ? trimmedEmail.slice(atIndex + 1) : '';
    if (
      atIndex <= 0 ||
      atIndex === trimmedEmail.length - 1 ||
      !domainPart.includes('.')
    ) {
      setError('请输入有效的邮箱地址');
      return;
    }
    if (!isLogin && password.length < 8) {
      setError('密码至少需要 8 个字符');
      return;
    }
    if (!isLogin && password.length > 128) {
      setError('密码不能超过 128 个字符');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (isLogin) {
        await auth.login(trimmedEmail, password);
      } else {
        await auth.register(nickname, trimmedEmail, password);
      }
    } catch (submissionError) {
      setError(authenticationErrorMessage(submissionError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen scroll={false} bottomInset={false} padded={false} silkBackdrop style={styles.screen}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.keyboardView, { paddingBottom: keyboardPadding }]}
      >
        <View
          style={[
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
          {!isLogin ? (
            <Pressable
              accessibilityLabel="返回登录页"
              accessibilityRole="button"
              onPress={() => router.replace(withNext('/login') as never)}
              style={({ pressed }) => [styles.backRow, pressed && styles.pressed]}
            >
              <Ionicons name="arrow-back" size={16} color={themeColors.amberAccentText} />
              <Text style={styles.backText}>返回登录页</Text>
            </Pressable>
          ) : null}

          <View style={styles.brandRow}>
            <TimeMateBrandMark size={42} />
            <View>
              <Text style={styles.brandName}>TimeMate</Text>
              <Text style={styles.brandLine}>深夜一盏暖灯，在意彼此也照顾自己</Text>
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

          <GlassCard variant="primary" level={2} style={styles.form}>
            {!isLogin ? (
              <View style={styles.field}>
                <Text style={styles.label}>昵称</Text>
                <TextInput
                  accessibilityLabel="昵称"
                  autoCapitalize="none"
                  autoComplete="name"
                  maxLength={20}
                  onChangeText={(next) => {
                    setNickname(next);
                    if (error) setError(null);
                  }}
                  placeholder="伴侣会看到这个名字"
                  placeholderTextColor={themeColors.inkSoft}
                  style={themedSharedStyles.input}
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
                onChangeText={(next) => {
                  setEmail(next);
                  if (error) setError(null);
                }}
                placeholder="you@example.com"
                placeholderTextColor={themeColors.inkSoft}
                style={themedSharedStyles.input}
                value={email}
              />
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>
                {isLogin ? '密码' : '密码（至少 8 位字符）'}
              </Text>
              <TextInput
                accessibilityLabel="密码"
                autoCapitalize="none"
                autoComplete={isLogin ? 'current-password' : 'new-password'}
                onChangeText={(next) => {
                  setPassword(next);
                  if (error) setError(null);
                }}
                placeholder="至少 8 个字符"
                placeholderTextColor={themeColors.inkSoft}
                secureTextEntry
                style={themedSharedStyles.input}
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
          </GlassCard>

          <View style={styles.switchRow}>
            <Text style={styles.switchHint}>
              {isLogin ? '还没有账号？' : '已经有账号？'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(withNext(isLogin ? '/register' : '/login') as never)}
            >
              <Text style={styles.switchAction}>{isLogin ? '去注册' : '去登录'}</Text>
            </Pressable>
          </View>

          {isLogin ? (
            <Pressable
              accessibilityLabel="忘记密码"
              accessibilityRole="button"
              onPress={() => router.push(withNext('/forgot-password') as never)}
              style={({ pressed }) => [styles.guestButton, pressed && styles.pressed]}
            >
              <Text style={styles.guestButtonText}>忘记密码？</Text>
            </Pressable>
          ) : null}

          {isLogin ? (
            <Pressable
              accessibilityLabel="暂不登录，返回体验"
              accessibilityRole="button"
              onPress={() => {
                auth.enterGuestMode?.();
                router.replace('/');
              }}
              style={({ pressed }) => [styles.guestButton, pressed && styles.pressed]}
            >
              <Text style={styles.guestButtonText}>暂不登录，返回体验</Text>
            </Pressable>
          ) : null}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
  screen: {
    flex: 1,
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flex: 1,
  },
  content: {
    flex: 1,
    maxWidth: 430,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: spacing.x5,
    paddingTop: spacing.x4,
    paddingBottom: spacing.x4,
    justifyContent: 'center',
    gap: spacing.x4,
  },
  contentKeyboardOpen: {
    justifyContent: 'flex-start',
    paddingTop: spacing.x3,
    gap: spacing.x3,
  },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.x1,
    paddingVertical: 4,
  },
  backText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x3,
  },
  brandName: {
    color: themeColors.lavenderDark,
    fontFamily: fonts.display,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800',
  },
  brandLine: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
  },
  heading: {
    gap: spacing.x2,
  },
  title: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
  },
  subtitle: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    maxWidth: 310,
  },
  form: {
    gap: spacing.x4,
    padding: spacing.x4,
  },
  field: {
    gap: spacing.x2,
  },
  label: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  error: {
    color: themeColors.danger,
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
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
  },
  switchAction: {
    color: themeColors.lavenderDark,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  guestButton: {
    alignSelf: 'center',
    paddingHorizontal: spacing.x4,
    paddingVertical: spacing.x2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    backgroundColor: themeColors.glassSurface,
  },
  guestButtonText: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.78,
  },
  });
}
