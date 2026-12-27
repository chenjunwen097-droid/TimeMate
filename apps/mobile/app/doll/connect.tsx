import { ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { BackButton, DevicePanel, Screen } from '../../src/components';
import { useThemeMode } from '../../src/theme';
import { detailTheme } from '../../src/theme/detailTheme';

export default function DollConnectScreen() {
  const mode = useThemeMode();
  const detail = detailTheme(mode);
  const router = useRouter();

  return (
    <Screen safeAreaBottom>
      <ScrollView contentContainerStyle={styles.container}>
        <BackButton onPress={() => router.back()} />
        <Text accessibilityRole="header" style={detail.pageTitle}>
          连接玩偶
        </Text>
        <DevicePanel />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 24,
    gap: 16, width: '100%', maxWidth: 600, alignSelf: 'center',
  },
});
