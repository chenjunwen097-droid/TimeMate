import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { Couple } from '@/api/couples';
import { createMaMaiTransport } from '@/api/mamai';
import { createPartnerStatusTransport } from '@/api/partnerStatus';
import { createPrivateVentTransport } from '@/api/privateVent';
import { createResponseGuidanceTransport } from '@/api/responseGuidance';
import { useAuth } from '@/auth/AuthContext';
import { scheduleAfterTransition } from '@/components/keyboardSync';
import { useCouple } from '@/couples/CoupleContext';
import { ConversationScreen } from '@/messages/ConversationScreen';
import {
  pickFileAttachment,
  pickMediaLibraryAssets,
  uploadMediaAsset,
  uploadVoiceAttachment,
} from '@/messages/attachments';
import { createLiveConversationTransport } from '@/messages/liveTransport';
import { createExpoVoiceRecorder } from '@/privateVent/recorder';
import type { VoiceRecorder } from '@/privateVent/types';
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { colors, fonts, spacing, ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

export { ConversationScreen } from '@/messages/ConversationScreen';

export default function ConversationRoute() {
  const { accessToken, request, user } = useAuth();
  const { couple } = useCouple();
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);

  if (!accessToken || !user || !couple) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={themeColors.amber} />
        <Text style={styles.loadingText}>正在连接你们的对话…</Text>
      </View>
    );
  }

  return (
    <LiveConversation
      accessToken={accessToken}
      couple={couple}
      currentUserId={user.id}
      currentUserAvatarKey={user.avatar_key}
      currentUserAvatarUrl={user.avatar_url}
      request={request}
    />
  );
}

function LiveConversation({
  accessToken,
  couple,
  currentUserId,
  currentUserAvatarKey,
  currentUserAvatarUrl,
  request,
}: {
  accessToken: string;
  couple: Couple;
  currentUserId: string;
  currentUserAvatarKey?: Couple['partner']['avatar_key'];
  currentUserAvatarUrl?: string | null;
  request: ReturnType<typeof useAuth>['request'];
}) {
  const transport = useMemo(
    () =>
      createLiveConversationTransport({
        request,
        accessToken,
        coupleId: couple.id,
      }),
    [accessToken, couple.id, request],
  );
  const guidanceTransport = useMemo(
    () => createResponseGuidanceTransport(request),
    [request],
  );
  const statusTransport = useMemo(
    () => createPartnerStatusTransport(request),
    [request],
  );
  const mamaiTransport = useMemo(
    () => createMaMaiTransport(request, accessToken),
    [accessToken, request],
  );
  const privateVentTransport = useMemo(
    () => createPrivateVentTransport(request),
    [request],
  );
  const [recorderReady, setRecorderReady] = useState(() =>
    Boolean(process.env.JEST_WORKER_ID),
  );
  const [voiceRecorder, setVoiceRecorder] = useState<VoiceRecorder | undefined>(
    undefined,
  );
  useEffect(() => {
    if (process.env.JEST_WORKER_ID) return undefined;
    return scheduleAfterTransition(() => {
      setRecorderReady(true);
    }, 280);
  }, []);
  const speechToTextTransport = useMemo(
    () => createSpeechToTextTransport(request),
    [request],
  );
  const filePicker = useMemo(() => () => pickFileAttachment(request), [request]);
  const mediaPicker = useMemo(() => pickMediaLibraryAssets, []);
  const mediaUploader = useMemo(
    () => (asset: Parameters<typeof uploadMediaAsset>[1]) =>
      uploadMediaAsset(request, asset),
    [request],
  );
  const voiceUploader = useMemo(
    () => (audio: Parameters<typeof uploadVoiceAttachment>[1]) =>
      uploadVoiceAttachment(request, audio),
    [request],
  );
  const partnerName = couple.partner.nickname || '你的伴侣';

  return (
    <>
      {recorderReady ? (
        <DeferredVoiceRecorderMount onRecorder={setVoiceRecorder} />
      ) : null}
      <ConversationScreen
        transport={transport}
        guidanceTransport={guidanceTransport}
        statusTransport={statusTransport}
        mamaiTransport={mamaiTransport}
        privateVentTransport={privateVentTransport}
        currentUserId={currentUserId}
        currentUserAvatarKey={currentUserAvatarKey}
        currentUserAvatarUrl={currentUserAvatarUrl}
        partnerName={partnerName}
        partnerAvatarKey={couple.partner.avatar_key}
        partnerAvatarUrl={couple.partner.avatar_url}
        filePicker={filePicker}
        mediaPicker={mediaPicker}
        mediaUploader={mediaUploader}
        voiceRecorder={voiceRecorder}
        voiceUploader={voiceUploader}
        speechToTextTransport={speechToTextTransport}
      />
    </>
  );
}

function DeferredVoiceRecorderMount({
  onRecorder,
}: {
  onRecorder: (recorder: VoiceRecorder) => void;
}) {
  const audioRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const voiceRecorder = useMemo(
    () => createExpoVoiceRecorder(audioRecorder),
    [audioRecorder],
  );
  useEffect(() => {
    onRecorder(voiceRecorder);
  }, [onRecorder, voiceRecorder]);
  return null;
}

function createStyles(themeColors: ThemeColors) {
  return StyleSheet.create({
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.x3,
      backgroundColor: themeColors.desk,
    },
    loadingText: {
      color: themeColors.inkSoft,
      fontFamily: fonts.body,
      fontSize: 12,
    },
  });
}
