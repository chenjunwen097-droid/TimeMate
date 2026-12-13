import { useRouter } from 'expo-router';
import { PropsWithChildren, useEffect, useRef } from 'react';

import { parsePushRoute } from '@/api/push';
import { useAuth } from '@/auth/AuthContext';

import { addPushOpenedListener } from './jpushBridge';
import { ensurePushRegistration } from './pushRegistration';

/**
 * Registers this phone for partner pushes after login and routes
 * notification taps to the whitelisted in-app screen. Guest/anonymous
 * sessions and builds without the native module are silent no-ops.
 */
export function PushProvider({ children }: PropsWithChildren) {
  const { status, user, request } = useAuth();
  const router = useRouter();
  const registeredForRef = useRef<string | null>(null);

  useEffect(() => {
    if (status !== 'authenticated' || !user) {
      registeredForRef.current = null;
      return;
    }
    if (registeredForRef.current === user.id) return;
    registeredForRef.current = user.id;
    void ensurePushRegistration(request);
  }, [status, user, request]);

  useEffect(() => {
    const unsubscribe = addPushOpenedListener((extras) => {
      const route = parsePushRoute(extras);
      if (route) {
        router.push(route as never);
      }
    });
    return () => unsubscribe?.();
  }, [router]);

  return <>{children}</>;
}
