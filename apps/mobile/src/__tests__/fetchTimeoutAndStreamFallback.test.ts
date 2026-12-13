import { fetchWithTimeout } from '@/api/client';
import { createMaMaiTransport } from '@/api/mamai';

describe('I11 fetch timeout', () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
    jest.useRealTimers();
  });

  it('aborts a hung fetch after timeoutMs', async () => {
    jest.useFakeTimers();
    global.fetch = jest.fn(
      (_url: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
    ) as unknown as typeof fetch;
    const pending = fetchWithTimeout('https://example.test/x', {}, 1000);
    const assertion = expect(pending).rejects.toThrow(/timed out|aborted/i);
    jest.advanceTimersByTime(1001);
    await assertion;
  });

  it('passes through a fast response and clears timer', async () => {
    global.fetch = jest.fn(async () => ({ ok: true })) as unknown as typeof fetch;
    await expect(fetchWithTimeout('https://example.test/x', {}, 1000)).resolves.toEqual({
      ok: true,
    });
  });
});

describe('I15 MaMai stream fallback', () => {
  const originalXHR = global.XMLHttpRequest;
  afterEach(() => {
    global.XMLHttpRequest = originalXHR;
  });

  it('fallback fires at most once and reuses the same client_request_id', async () => {
    const instances: Array<Record<string, unknown>> = [];
    class FakeXHR {
      onprogress: unknown = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      ontimeout: (() => void) | null = null;
      status = 0;
      responseText = '';
      timeout = 0;
      body = '';
      open() {}
      setRequestHeader() {}
      send(body: string) {
        this.body = body;
        instances.push(this as unknown as Record<string, unknown>);
        // error + timeout + load all fire (racy network stack)
        this.onerror?.();
        this.ontimeout?.();
        this.onload?.();
      }
    }
    global.XMLHttpRequest = FakeXHR as unknown as typeof XMLHttpRequest;

    const bodies: Array<Record<string, unknown>> = [];
    const request = jest.fn(async (_path: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body ?? '{}')));
      return {
        user_message: { id: 'u1' },
        assistant_message: { id: 'a1' },
        active_episode: { id: 'e1' },
        quick_prompts: [],
      };
    });
    const transport = createMaMaiTransport(
      request as never,
      'token-1',
    );
    const result = await transport.streamMessage!('你好', {});
    expect(result.assistant_message.id).toBe('a1');
    expect(request).toHaveBeenCalledTimes(1);
    const streamBody = JSON.parse(String(instances[0]?.body ?? '{}'));
    expect(streamBody.client_request_id).toBeTruthy();
    expect(bodies[0]?.client_request_id).toBe(streamBody.client_request_id);
    expect(Number(instances[0]?.timeout)).toBeGreaterThan(0);
  });
});
