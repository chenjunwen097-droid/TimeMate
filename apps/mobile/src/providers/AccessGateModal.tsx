import { Modal, StyleSheet, View } from 'react-native';

import { useRouter } from 'expo-router';
import { AccessCard } from '../components/AccessCard';
import { useThemeMode } from '../theme';
import { pearl } from '../theme/pearl';
import { useAuth } from './AuthProvider';

/**
 * Unified graceful-interception modal for guest & unpaired actions (`spec.md` §2.2 & §6).
 * Uses `opaque` GlassSurface to prevent underlying list/header text ghosting.
 */
export function AccessGateModal() {
  const { gatePrompt, dismissGate } = useAuth();
  const light = useThemeMode() === 'light';
  const router = useRouter();

  if (!gatePrompt) {
    return null;
  }

  const primaryLabel = gatePrompt.outcome === 'redirect_login' ? '去登录' : '去配对';

  const handleConfirm = () => {
    const targetRoute = gatePrompt.route;
    dismissGate();
    // TODO(FE-03): Remove cast once /(auth)/login and /pairing routes exist for typedRoutes.
    router.push(targetRoute as never);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={dismissGate}>
      <View style={[styles.backdrop, light && pearl.scrim, light && styles.lightInset]}>
        <AccessCard
          title={gatePrompt.title}
          message={gatePrompt.message}
          primaryLabel={primaryLabel}
          dismissLabel="先看看"
          onDismiss={dismissGate}
          onConfirm={handleConfirm}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10,6,3,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  lightInset: { paddingHorizontal: 8 },
});
