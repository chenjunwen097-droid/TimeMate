import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import type { Couple } from '@/api/couples';
import { createPartnerStatusTransport } from '@/api/partnerStatus';
import { createResponseGuidanceTransport } from '@/api/responseGuidance';
import { createUnderstandingFeedbackTransport } from '@/api/understandingFeedback';
import { useAuth } from '@/auth/AuthContext';
import { useCouple } from '@/couples/CoupleContext';
import { ConversationScreen } from '@/messages/ConversationScreen';
import { createLiveConversationTransport } from '@/messages/liveTransport';
import { colors, fonts, spacing } from '@/theme';

export { ConversationScreen } from '@/messages/ConversationScreen';

export default function ConversationRoute() {
  const { accessToken, request, user } = useAuth();
  const { couple } = useCouple();

  if (!accessToken || !user || !couple) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.lavender} />
        <Text style={styles.loadingText}>正在连接你们的对话…</Text>
      </View>
    );
  }

  return (
    <LiveConversation
      accessToken={accessToken}
      couple={couple}
      currentUserId={user.id}
      request={request}
    />
  );
}

function LiveConversation({
  accessToken,
  couple,
  currentUserId,
  request,
}: {
  accessToken: string;
  couple: Couple;
  currentUserId: string;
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
  const feedbackTransport = useMemo(
    () => createUnderstandingFeedbackTransport(request),
    [request],
  );
  const partnerName = couple.partner.email.split('@')[0] || '你的伴侣';

  return (
    <ConversationScreen
      transport={transport}
      guidanceTransport={guidanceTransport}
      statusTransport={statusTransport}
      feedbackTransport={feedbackTransport}
      currentUserId={currentUserId}
      partnerName={partnerName}
    />
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
    backgroundColor: colors.paper,
  },
  loadingText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
  },
});
