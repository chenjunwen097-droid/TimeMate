import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname, useRouter } from 'expo-router';
import { evaluateRouteAccess } from '../auth/permissions';
import { AccessCard } from '../components/AccessCard';
import { useThemeMode, useThemeTokens } from '../theme';
import { PearlBackdrop } from '../components/Screen';
import { useAuth } from './AuthProvider';

/**
 * Root-shell route guard (#64 F2): deep links / restored routes to
 * restricted pages get the same three-tier interception as in-app taps,
 * instead of relying on each page remembering to gate itself.
 *
 * Rendered as an opaque overlay above the navigator (unmounting the
 * Stack would lose navigation state and break the login/pairing jump).
 * 'allow' / 'sandbox' / unmapped routes render nothing, so guest sandbox
 * pages stay reachable. While cold-start session restore is still
 * settling (`restoring`) the tier is not final, so nothing is blocked —
 * a signed-in user must never flash the guest gate.
 */
export function RouteAccessGuard() {
  const light = useThemeMode() === 'light';
  const tokens = useThemeTokens();
  const router = useRouter();
  const pathname = usePathname();
  const { tier, restoring } = useAuth();

  if (restoring || !pathname) {
    return null;
  }
  const decision = evaluateRouteAccess(tier, pathname);
  if (
    !decision ||
    decision.outcome === 'allow' ||
    decision.outcome === 'sandbox' ||
    !decision.route
  ) {
    return null;
  }

  const primaryLabel = decision.outcome === 'redirect_login' ? '去登录' : '去配对';
  const targetRoute = decision.route;

  return (
    <View style={[styles.backdrop, light && styles.lightInset]} accessibilityViewIsModal>
      {light ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <PearlBackdrop />
        </View>
      ) : (
        <LinearGradient colors={tokens.bgGradient} style={StyleSheet.absoluteFill} />
      )}
      <AccessCard
        title={decision.title}
        message={decision.message}
        primaryLabel={primaryLabel}
        dismissLabel="返回首页"
        onDismiss={() => router.replace('/(tabs)' as never)}
        onConfirm={() => router.push(targetRoute as never)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    zIndex: 900,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  lightInset: { paddingHorizontal: 8 },
});
