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
      style={[styles.screen, { paddingBottom: Math.max(insets.bottom + 12, 18) }]}
    >
      <PageHeader
        title="麦麦偏好与沟通守护"
        subtitle="私人记忆仅自己可见，守护开关需双方共同同意"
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
