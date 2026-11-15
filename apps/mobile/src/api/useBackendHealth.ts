import { useCallback, useEffect, useState } from 'react';

import { BackendHealth, checkBackendHealth } from './client';

export type BackendHealthState = 'loading' | 'healthy' | 'unavailable';

export function useBackendHealth(checkHealth = checkBackendHealth) {
  const [state, setState] = useState<BackendHealthState>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;

    checkHealth()
      .then((health: BackendHealth) => {
        if (isCurrent) {
          setState(health.status === 'ok' ? 'healthy' : 'unavailable');
        }
      })
      .catch(() => {
        if (isCurrent) setState('unavailable');
      });

    return () => {
      isCurrent = false;
    };
  }, [attempt, checkHealth]);

  const retry = useCallback(() => {
    setState('loading');
    setAttempt((current) => current + 1);
  }, []);

  return { state, retry };
}
