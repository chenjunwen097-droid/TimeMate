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
          <Stack.Screen name="mamai/index" />
          <Stack.Screen name="memories/index" />
          <Stack.Screen name="private-vent/index" />
          <Stack.Screen name="private-vent/voice" />
          <Stack.Screen name="relationship/story-game" />
          <Stack.Screen name="relationship/sandbox" />
          <Stack.Screen name="emotion/card" />
          <Stack.Screen name="emotion/card-preview" />
          <Stack.Screen name="emotion/capsule" />
          <Stack.Screen name="emotion/capsule-result" />
          <Stack.Screen name="emotion/diary" />
          <Stack.Screen name="emotion/tags" />
          <Stack.Screen name="emotion/assets" />
          <Stack.Screen name="guidance" options={{ presentation: 'transparentModal' }} />
        </Stack>
      </PrototypeProvider>
    </SafeAreaProvider>
  );
}
