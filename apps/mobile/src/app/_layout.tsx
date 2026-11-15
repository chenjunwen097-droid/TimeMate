import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { PrototypeProvider } from '@/prototype/PrototypeContext';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PrototypeProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="conversation/index" />
          <Stack.Screen name="private-vent/index" />
          <Stack.Screen name="private-vent/voice" />
          <Stack.Screen name="guidance" options={{ presentation: 'transparentModal' }} />
        </Stack>
      </PrototypeProvider>
    </SafeAreaProvider>
  );
}
