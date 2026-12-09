import { useMemo } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { createMaMaiTransport } from '@/api/mamai';
import { useAuth } from '@/auth/AuthContext';
import { PageHeader, Screen } from '@/components/AppChrome';
import { MaMaiPreferencesPanel } from '@/mamai/MaMaiPreferencesPanel';
import { spacing } from '@/theme';

export default function MaMaiSettingsScreen() {
  const { request, accessToken } = useAuth();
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
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <MaMaiPreferencesPanel transport={transport} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: {
    gap: spacing.x3,
  },
  scrollContent: {
    paddingBottom: spacing.x6,
  },
});
