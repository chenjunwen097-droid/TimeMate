import { RecordingPresets, useAudioRecorder } from 'expo-audio';
import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { Couple } from '@/api/couples';
import { createMaMaiTransport } from '@/api/mamai';
import { createPartnerStatusTransport } from '@/api/partnerStatus';
import { createPrivateVentTransport } from '@/api/privateVent';
import { createResponseGuidanceTransport } from '@/api/responseGuidance';
import { useAuth } from '@/auth/AuthContext';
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
import { createSpeechToTextTransport } from '@/speechToText/transport';
import { colors, fonts, spacing } from '@/theme';

export { ConversationScreen } from '@/messages/ConversationScreen';

export default function ConversationRoute() {
  const { accessToken, request, user } = useAuth();
  const { couple } = useCouple();

  if (!accessToken || !user || !couple) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.amber} />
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
  const audioRecorder = useAudioRecorder({
    ...RecordingPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  const voiceRecorder = useMemo(
    () => createExpoVoiceRecorder(audioRecorder),
    [audioRecorder],
  );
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
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
    backgroundColor: colors.desk,
  },
  loadingText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
});
