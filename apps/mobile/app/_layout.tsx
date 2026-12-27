import { Stack } from 'expo-router';
import { AppProviders } from '../src/providers';
import { RoomTheme } from '../src/providers/OverlayTheme';

export default function RootLayout() {
  return (
    <AppProviders>
      <Stack
        screenOptions={{ headerShown: false }}
        screenLayout={({ route, children }) =>
          route.name === 'room' ? <RoomTheme>{children}</RoomTheme> : <>{children}</>
        }
      >
        <Stack.Screen name="(tabs)" />
      </Stack>
    </AppProviders>
  );
}
