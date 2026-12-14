import { useMemo } from 'react';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createMaMaiTransport } from '@/api/mamai';
import { useAuth } from '@/auth/AuthContext';
import { PageHeader, PrimaryButton, Screen } from '@/components/AppChrome';
import { MaMaiPreferencesPanel } from '@/mamai/MaMaiPreferencesPanel';
import { fonts, spacing, type ThemeColors, typeScale } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export default function MaMaiSettingsScreen() {
  const { request, accessToken, user } = useAuth();
  const { colors: themeColors } = useTheme();
  const styles = createStyles(themeColors);
  const insets = useSafeAreaInsets();
  const transport = useMemo(
    () => createMaMaiTransport(request, accessToken),
    [request, accessToken],
  );

  return (
    <Screen
      scroll={false}
      bottomInset={false}
      silkBackdrop
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader
        title="麦麦守护与偏好"
        subtitle="透明掌握隐私边界 · 记忆与守护均可随时撤回"
      />
      {user ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.scrollContent}
        >
          <MaMaiPreferencesPanel transport={transport} />
        </ScrollView>
      ) : (
        <View style={styles.guestGuide}>
          <Text style={styles.guestGuideText}>
            登录后才能设置麦麦守护与偏好，先去「我的」登录吧。
          </Text>
          <PrimaryButton
            label="去登录"
            onPress={() => router.push('/login')}
          />
        </View>
      )}
    </Screen>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  screen: {
    gap: spacing.x3,
  },
  scrollContent: {
    paddingBottom: spacing.x6,
  },
  guestGuide: {
    gap: spacing.x4,
    paddingTop: spacing.x6,
  },
  guestGuideText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    ...typeScale.body,
    textAlign: 'center',
  },
  });
