import { createGenerationGuard, createPoller } from '@/utils/polling';

describe('I14 poller', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('in-flight guard: slow task never overlaps, trigger coalesces to one rerun', async () => {
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const poller = createPoller(
      async () => {
        calls += 1;
        if (calls === 1) await gate;
      },
      1000,
      { isForeground: () => true },
    );
    poller.start();
    await jest.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    // interval ticks + manual triggers while in flight
    await jest.advanceTimersByTimeAsync(3000);
    poller.trigger();
    poller.trigger();
    expect(calls).toBe(1);
    release();
    await jest.advanceTimersByTimeAsync(0);
    // exactly one coalesced rerun
    expect(calls).toBe(2);
    poller.stop();
  });

  it('pauses in background and refreshes immediately on foreground', async () => {
    let foreground = true;
    let listener: ((state: string) => void) | null = null;
    let calls = 0;
    const poller = createPoller(
      async () => {
        calls += 1;
      },
      1000,
      {
        isForeground: () => foreground,
        subscribeAppState: (cb) => {
          listener = cb;
          return () => {
            listener = null;
          };
        },
      },
    );
    poller.start();
    await jest.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    foreground = false;
    listener!('background');
    await jest.advanceTimersByTimeAsync(5000);
    expect(calls).toBe(1);
    foreground = true;
    listener!('active');
    await jest.advanceTimersByTimeAsync(0);
    expect(calls).toBe(2);
    poller.stop();
    expect(listener).toBeNull();
  });
});

describe('I17 generation guard', () => {
  it('stale generation is not current after a newer begin/invalidate', () => {
    const guard = createGenerationGuard();
    const first = guard.begin();
    expect(guard.isCurrent(first)).toBe(true);
    const second = guard.begin();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);
    guard.invalidate();
    expect(guard.isCurrent(second)).toBe(false);
  });
});
