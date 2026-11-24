import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { createCommonMemoryTransport } from '@/api/commonMemories';
import { sendSharedMessage } from '@/api/messages';
import { createStatusCardTransport } from '@/api/statusCards';
import { AuthProvider, useAuth } from '@/auth/AuthContext';
import { CoupleProvider, useCouple } from '@/couples/CoupleContext';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import type { CapsuleVoiceAudio } from '@/prototype/types';
import { colors, fonts, spacing } from '@/theme';

export default function RootLayout() {
  useFonts({
    DiaryPen: require('../../assets/fonts/DiaryPen.ttf'),
  });

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <CoupleBoundary>
          <PrototypeBoundary>
            <StatusBar style="light" />
            <RootNavigator />
          </PrototypeBoundary>
        </CoupleBoundary>
      </AuthProvider>
    </SafeAreaProvider>
  );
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
      key={memorySync ? 'shared-memories' : 'local-placeholder'}
      statusSync={statusSync}
      memorySync={memorySync}
      sendCapsuleMessage={sendCapsuleMessage}
      useFixtureStatusCards={false}
      currentNickname={user?.nickname}
    >
      {children}
    </PrototypeProvider>
  );
}

function RootNavigator() {
  const { status, guestMode } = useAuth();
  const couple = useCouple();

  if (
    status === 'loading' ||
    (status === 'authenticated' && couple.status === 'loading')
  ) {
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
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Protected
        guard={canEnterApp}
        redirectTo={authenticated ? '/pairing' : '/login'}
      >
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
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x2,
    backgroundColor: colors.desk,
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
