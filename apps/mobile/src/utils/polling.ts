import { AppState } from 'react-native';

/**
 * I14: shared poller — in-flight guard (no overlap / out-of-order apply),
 * trigger coalescing (WS bursts collapse to one rerun), background pause
 * with immediate refresh on foreground.
 */
export interface Poller {
  start: () => void;
  stop: () => void;
  trigger: () => void;
}

export function createPoller(
  task: () => Promise<void>,
  intervalMs: number,
  options: {
    isForeground?: () => boolean;
    subscribeAppState?: (
      cb: (state: string) => void,
    ) => () => void;
    runImmediately?: boolean;
  } = {},
): Poller {
  const isForeground =
    options.isForeground ??
    (() => AppState.currentState !== 'background');
  const subscribeAppState =
    options.subscribeAppState ??
    ((cb: (state: string) => void) => {
      const sub = AppState.addEventListener('change', cb);
      return () => sub.remove();
    });

  let timer: ReturnType<typeof setInterval> | null = null;
  let unsubscribe: (() => void) | null = null;
  let inFlight = false;
  let pendingRerun = false;
  let stopped = true;

  const run = () => {
    if (stopped || !isForeground()) return;
    if (inFlight) {
      pendingRerun = true;
      return;
    }
    inFlight = true;
    void task()
      .catch(() => undefined)
      .finally(() => {
        inFlight = false;
        if (pendingRerun && !stopped) {
          pendingRerun = false;
          run();
        }
      });
  };

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      unsubscribe = subscribeAppState((state) => {
        if (state === 'active') run();
      });
      timer = setInterval(run, intervalMs);
      if (options.runImmediately !== false) run();
    },
    stop() {
      stopped = true;
      pendingRerun = false;
      if (timer) clearInterval(timer);
      timer = null;
      unsubscribe?.();
      unsubscribe = null;
    },
    trigger() {
      run();
    },
  };
}

/** I17: generation guard so stale page loads cannot overwrite cursors. */
export interface GenerationGuard {
  begin: () => number;
  isCurrent: (generation: number) => boolean;
  invalidate: () => void;
}

export function createGenerationGuard(): GenerationGuard {
  let current = 0;
  return {
    begin() {
      current += 1;
      return current;
    },
    isCurrent(generation: number) {
      return generation === current;
    },
    invalidate() {
      current += 1;
    },
  };
}
