import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createCommonMemoryTransport } from '@/api/commonMemories';
import { sendSharedMessage } from '@/api/messages';
import { createStatusCardTransport } from '@/api/statusCards';
import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { useKeyboardMetrics } from '@/components/keyboardOverlap';
import { AppKeyboardProvider } from '@/components/keyboardSync';
import { LaunchSplashOverlay } from '@/components/LaunchSplashOverlay';
import { CoupleProvider, useCouple } from '@/couples/CoupleContext';
import { DollProvider } from '@/doll/DollProvider';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import type { CapsuleVoiceAudio } from '@/prototype/types';
import { PushProvider } from '@/push/PushProvider';
import { colors, fonts, spacing } from '@/theme';
import { ThemeProvider, useTheme } from '@/theme/ThemeContext';
import { DARK_THEME } from '@/theme/themeTokens';
import { resolveAppReady } from '@/utils/appReady';

if (Platform.OS !== 'web' && !process.env.JEST_WORKER_ID) {
  SplashScreen.preventAutoHideAsync().catch(() => undefined);
}

function KeyboardHeightObserver() {
  useKeyboardMetrics();
  return null;
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    DiaryPen: require('../../assets/fonts/DiaryPen.ttf'),
  });
  const [fontTimedOut, setFontTimedOut] = useState(false);
  useEffect(() => {
    if (fontsLoaded || fontError) return undefined;
    // I20: never strand the splash on a slow/corrupt font.
    const timer = setTimeout(() => setFontTimedOut(true), 3000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);
  const fontsReady = resolveAppReady({ fontsLoaded, fontError, fontTimedOut });
  const splashHiddenRef = useRef(false);
  const hideNativeSplash = useCallback(() => {
    if (splashHiddenRef.current || Platform.OS === 'web' || process.env.JEST_WORKER_ID) {
      return;
    }
    splashHiddenRef.current = true;
    SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' || process.env.JEST_WORKER_ID) return undefined;
    const fallback = setTimeout(hideNativeSplash, 260);
    return () => clearTimeout(fallback);
  }, [hideNativeSplash]);

  return (
    <GestureHandlerRootView style={styles.rootStage}>
      <SafeAreaProvider>
        <AppKeyboardProvider>
          <KeyboardHeightObserver />
          <AuthProvider>
            <PushProvider>
              <ThemeProvider>
              <DollProvider>
                <CoupleBoundary>
                  <PrototypeBoundary>
                    <ThemedStatusBar />
                    <RootNavigator fontsLoaded={fontsReady} onSplashPainted={hideNativeSplash} />
                  </PrototypeBoundary>
                </CoupleBoundary>
              </DollProvider>
              </ThemeProvider>
            </PushProvider>
          </AuthProvider>
        </AppKeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function ThemedStatusBar() {
  const { isDark } = useTheme();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
}

function CoupleBoundary({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return <CoupleProvider key={user?.id ?? 'anonymous'}>{children}</CoupleProvider>;
}

function PrototypeBoundary({ children }: { children: React.ReactNode }) {
  const { status: authStatus, request, user } = useAuth();
  const { status: coupleStatus } = useCouple();
  const statusSync = useMemo(
    () =>
      authStatus === 'authenticated' && coupleStatus === 'paired'
        ? createStatusCardTransport(request)
        : undefined,
    [authStatus, coupleStatus, request],
  );
  const memorySync = useMemo(
    () =>
      authStatus === 'authenticated' && coupleStatus === 'paired'
        ? createCommonMemoryTransport(request)
        : undefined,
    [authStatus, coupleStatus, request],
  );
  const sendCapsuleMessage = useMemo(
    () =>
      authStatus === 'authenticated' && coupleStatus === 'paired'
        ? async (
            content: string,
            voiceDurationMs: number,
            audio?: CapsuleVoiceAudio | null,
          ) => {
            let objectKey: string | undefined;
            if (audio?.uri) {
              const uploaded = await uploadLocalMedia(request, {
                kind: 'voice',
                uri: audio.uri,
                contentType: audio.contentType,
                sizeBytes: audio.sizeBytes,
                fileName: audio.fileName,
                durationMs: voiceDurationMs,
              });
              objectKey = uploaded.object_key;
            }
            await sendSharedMessage(
              request,
              {
                content,
                message_type: 'capsule',
                metadata: {
                  emotion: 'missing',
                  source: 'voice',
                  duration_ms: voiceDurationMs,
                  sealed: true,
                  ...(objectKey ? { object_key: objectKey } : {}),
                },
              },
              `capsule-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            );
          }
        : undefined,
    [authStatus, coupleStatus, request],
  );
  return (
    <PrototypeProvider
      key={`${user?.id ?? 'guest'}:${memorySync ? 'shared-memories' : 'local-placeholder'}`}
      statusSync={statusSync}
      memorySync={memorySync}
      sendCapsuleMessage={sendCapsuleMessage}
      useFixtureStatusCards={false}
      currentNickname={user?.nickname}
      currentUserId={user?.id ?? null}
    >
      {children}
    </PrototypeProvider>
  );
}

function RootNavigator({
  fontsLoaded,
  onSplashPainted,
}: {
  fontsLoaded: boolean;
  onSplashPainted?: () => void;
}) {
  const { status, guestMode } = useAuth();
  const couple = useCouple();
  const loadingState =
    status === 'loading' ||
    (status === 'authenticated' && couple.status === 'loading');
  const appReady = !loadingState && (fontsLoaded || Boolean(process.env.JEST_WORKER_ID));

  if (loadingState && process.env.JEST_WORKER_ID) {
    return (
      <View style={styles.loading}>
        <View style={styles.loadingMark}>
          <ActivityIndicator color={colors.amber} />
        </View>
        <Text style={styles.loadingTitle}>TimeMate</Text>
        <Text style={styles.loadingBody}>正在进入 TimeMate…</Text>
      </View>
    );
  }

  const authenticated = status === 'authenticated';
  const paired = authenticated && couple.status === 'paired';
  const canEnterApp = paired || (authenticated && couple.skippedPairing) || guestMode;
  const needsPairing = authenticated && !paired;
  return (
    <View style={styles.rootStage}>
      {!loadingState ? (
        <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
          <Stack.Protected
            guard={canEnterApp}
            redirectTo={authenticated ? '/pairing' : '/login'}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="doll/light" />
            <Stack.Screen name="room/index" options={{ animation: 'fade' }} />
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
            <Stack.Screen name="emotion/diary-editor" />
            <Stack.Screen name="emotion/tags" />
            <Stack.Screen name="emotion/assets" />
            <Stack.Screen name="profile/edit" />
            <Stack.Screen name="profile/mamai-settings" />
          </Stack.Protected>

          <Stack.Protected
            guard={needsPairing}
            redirectTo={canEnterApp ? '/' : '/login'}
          >
            <Stack.Screen name="pairing/index" />
          </Stack.Protected>

          <Stack.Protected guard={!authenticated && !guestMode} redirectTo="/">
            <Stack.Screen name="(auth)" />
          </Stack.Protected>
        </Stack>
      ) : null}
      <LaunchSplashOverlay appReady={appReady} onFirstPaint={onSplashPainted} />
    </View>
  );
}

const styles = StyleSheet.create({
  rootStage: {
    flex: 1,
    // v4 fixup（票01遗留）：与 LaunchSplashOverlay 同一 token 来源
    // （baseGradient 起点），原 colors.desk 冷启动过渡会跳一档色。
    backgroundColor: DARK_THEME.bg.baseGradient[0],
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    backgroundColor: DARK_THEME.bg.baseGradient[0],
  },
  loadingMark: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.warmBorder,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    marginBottom: spacing.x2,
  },
  loadingTitle: {
    color: colors.ink,
    fontFamily: fonts.display,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
  },
  loadingBody: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
});
