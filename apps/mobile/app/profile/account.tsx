import { useState } from 'react';
import { Modal, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useRouter } from 'expo-router';
import {
  authErrorMessage,
  BACKEND_NOT_CONFIGURED_MESSAGE,
  getConfiguredAuthClient,
} from '../../src/auth/authClient';
import { isValidPassword } from '../../src/auth/authValidation';
import { ChevronRight, Download, KeyRound, Mail, Trash2 } from 'lucide-react-native';
import {
  BackButton,
  DangerButton,
  GhostButton,
  GlassSurface,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from '../../src/components';
import { DialogActions, DialogFrame } from '../../src/components/DialogFrame';
import { evaluateRouteAccess } from '../../src/auth/permissions';
import { useAuth } from '../../src/providers';
import { IdentityField } from '../../src/components/identity/IdentityField';
import { IdentityHeading, SettingsTitle } from '../../src/components/identity/IdentityLayout';
import { useThemeMode, useThemeTokens } from '../../src/theme';
import { pearl } from '../../src/theme/pearl';

export default function AccountSecurityScreen() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const FormScroll = light ? KeyboardAwareScrollView : ScrollView;
  const PasswordButton = light ? PrimaryButton : SecondaryButton;
  const router = useRouter();
  const { user, tier, requestAccess, signOut } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Route guard (#64): guest deep-link must not reach account security.
  const guard = evaluateRouteAccess(tier, '/profile/account');
  if (guard && guard.outcome !== 'allow' && guard.outcome !== 'sandbox') {
    return (
      <Screen safeAreaBottom>
        <View style={styles.container}>
          <BackButton onPress={() => router.back()} />
          <IdentityHeading title="账号与安全" />
          <Text style={[styles.gateSub, { color: tokens.textSecondary }]}>{guard.message}</Text>
          <PrimaryButton
            label="去登录"
            onPress={() => requestAccess('profile_edit', '/profile/account')}
          />
        </View>
      </Screen>
    );
  }

  const clientOrError = () => {
    const client = getConfiguredAuthClient();
    if (!client) setError(BACKEND_NOT_CONFIGURED_MESSAGE);
    return client;
  };

  const handleChangePassword = async () => {
    if (!isValidPassword(newPassword)) {
      setError('新密码至少需要 8 位字符');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('两次输入的新密码不一致');
      return;
    }
    const client = clientOrError();
    if (!client) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const session = await client.changePassword(currentPassword, newPassword);
      await client.persistSession(session);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('密码已修改，其他设备上的登录已失效。');
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    const client = clientOrError();
    if (!client) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const data = await client.exportAccount();
      await Share.share({
        title: 'TimeMate 我的数据导出',
        message: JSON.stringify(data, null, 2),
      });
      setNotice('数据已导出，可通过系统分享保存。');
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    const client = clientOrError();
    if (!client) return;
    setError(null);
    setBusy(true);
    try {
      await client.deleteAccount(deletePassword);
      setConfirmDeleteOpen(false);
      await signOut();
      router.replace('/(tabs)/profile' as never);
    } catch (err) {
      setConfirmDeleteOpen(false);
      setError(
        `${authErrorMessage(err)}（配对中或解绑冷静期内不能注销，请先解除配对并等待冷静期结束）`,
      );
    } finally {
      setBusy(false);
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

        <IdentityHeading title="账号与安全" />

        <GlassSurface
          level={light ? 'L2' : 'L1'}
          fillGradient={light ? pearl.blush : undefined}
          contentStyle={styles.card}
        >
          <View style={[styles.rowLast, light && styles.emailRow]}>
            {light ? (
              <View style={styles.emailIcon}>
                <Mail color={tokens.textAccent} size={20} strokeWidth={1.8} />
              </View>
            ) : null}
            <Text style={[styles.label, { color: tokens.textSecondary }]}>绑定邮箱</Text>
            <Text style={[styles.value, { color: tokens.textPrimary }, light && styles.email]}>
              {user?.email ?? '未登录'}
            </Text>
          </View>
        </GlassSurface>

        {user ? (
          <>
            <GlassSurface
              level={light ? 'L2' : 'L1'}
              fillGradient={light ? pearl.warm : undefined}
              contentStyle={styles.section}
            >
              <SettingsTitle title="修改密码" icon={KeyRound} />
              <IdentityField
                value={currentPassword}
                onChangeText={setCurrentPassword}
                placeholder="当前密码"
                secureTextEntry
                autoComplete="current-password"
              />
              <IdentityField
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="新密码（至少 8 位）"
                secureTextEntry
                autoComplete="new-password"
              />
              <IdentityField
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="再次输入新密码"
                secureTextEntry
                autoComplete="new-password"
              />
              <PasswordButton
                label={busy ? '处理中...' : '确认修改密码'}
                onPress={() => void handleChangePassword()}
                disabled={busy}
              />
              <GhostButton
                align="flex-start"
                label={light ? '忘记密码？用邮箱重置' : '忘了当前密码？用邮箱验证码重置'}
                trailingIcon={ChevronRight}
                color={tokens.textSecondary}
                onPress={() => router.push('/(auth)/forgot-password' as never)}
              />
            </GlassSurface>

            <GlassSurface
              level={light ? 'L2' : 'L1'}
              fillGradient={light ? pearl.reading : undefined}
              contentStyle={styles.section}
            >
              <SettingsTitle title="我的数据" icon={Download} />
              <Text style={[styles.hint, { color: tokens.textSecondary }]}>
                导出你的账号资料、消息、麦麦对话与状态卡记录（JSON）。
              </Text>
              <SecondaryButton
                label={busy ? '处理中...' : '导出我的数据'}
                onPress={() => void handleExport()}
                disabled={busy}
              />
            </GlassSurface>

            <GlassSurface
              level={light ? 'L2' : 'L1'}
              fillGradient={light ? pearl.reading : undefined}
              contentStyle={styles.section}
            >
              <SettingsTitle title="注销账号" icon={Trash2} danger />
              <Text style={[styles.hint, { color: tokens.textSecondary }]}>
                注销后账号资料将被清除且不可恢复。配对中或解绑冷静期内不能注销。
              </Text>
              <IdentityField
                value={deletePassword}
                onChangeText={setDeletePassword}
                placeholder="输入当前密码以确认注销"
                secureTextEntry
                autoComplete="current-password"
              />
              <DangerButton
                label="注销账号"
                onPress={() => {
                  if (!deletePassword) {
                    setError('请先输入当前密码');
                    return;
                  }
                  setError(null);
                  setConfirmDeleteOpen(true);
                }}
                disabled={busy}
              />
            </GlassSurface>
          </>
        ) : null}

        {notice ? <Text style={[styles.notice, { color: tokens.textAccent }]}>{notice}</Text> : null}
        {error ? <Text style={[styles.error, { color: tokens.danger }]}>{error}</Text> : null}

        <SecondaryButton
          label="退出登录"
          onPress={async () => {
            await signOut();
            router.replace('/(tabs)/profile' as never);
          }}
        />
      </FormScroll>

      <Modal
        transparent
        animationType="fade"
        visible={confirmDeleteOpen}
        onRequestClose={() => setConfirmDeleteOpen(false)}
      >
        <View style={[styles.modalBackdrop, light && styles.lightBackdrop]}>
          <DialogFrame gutter={light ? 16 : 24}>
            <Text style={[styles.modalTitle, { color: tokens.textPrimary }, light && pearl.sectionTitle]}>
              二次确认：注销账号？
            </Text>
            <Text style={[styles.hint, { color: tokens.textSecondary }]}>
              这是不可恢复的操作：账号将被注销，登录状态立即失效。如需保留数据，请先导出。
            </Text>
            <DialogActions>
              <SecondaryButton
                compact
                label="取消"
                onPress={() => setConfirmDeleteOpen(false)}
                disabled={busy}
              />
              <DangerButton
                compact
                label={busy ? '注销中...' : '确认注销'}
                onPress={() => void handleDeleteAccount()}
                disabled={busy}
              />
            </DialogActions>
          </DialogFrame>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lightScroll: { paddingHorizontal: 16, width: '100%', maxWidth: 600, alignSelf: 'center' },
  container: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 40, gap: 16 },
  card: { paddingHorizontal: 18 },
  section: { padding: 18, gap: 12 },
  emailRow: { gap: 10 },
  email: { flex: 1, textAlign: 'right', lineHeight: 21, fontWeight: '600' },
  emailIcon: {
    width: 38, height: 38, borderRadius: 13, backgroundColor: '#FFEBCF',
    alignItems: 'center', justifyContent: 'center',
  },
  lightBackdrop: { backgroundColor: 'rgba(52,34,25,0.42)' },
  rowLast: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 16,
  },
  label: { fontSize: 14, fontWeight: '500' },
  value: { fontSize: 14 },
  hint: { fontSize: 13, lineHeight: 19 },
  notice: { fontSize: 13, fontWeight: '600' },
  error: { fontSize: 13, lineHeight: 19 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontSize: 17, fontWeight: '700' },
  gateSub: { fontSize: 14, lineHeight: 21 },
});
