import { ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { BackButton, DevicePanel, Screen } from '../../src/components';
import { useThemeMode, useThemeTokens } from '../../src/theme';
import { pearl } from '../../src/theme/pearl';

export default function DollConnectScreen() {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const router = useRouter();

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={[styles.container, light && styles.lightContainer]}>
        <BackButton onPress={() => router.back()} />
        <Text accessibilityRole="header" style={light ? pearl.pageTitle : [styles.heading, { color: tokens.textPrimary }]}>
          连接玩偶
        </Text>
        <DevicePanel />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 14, paddingBottom: 24, gap: 14 },
  lightContainer: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 16, gap: 16 },
  heading: { fontSize: 26, fontWeight: '700' },
});
