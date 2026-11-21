import { createStatusCardTransport } from '@/api/statusCards';

describe('Status Card transport', () => {
  it('loads, publishes, and removes memories through authenticated endpoints', async () => {
    const request = jest.fn(async () => ({}) as never);
    const transport = createStatusCardTransport(request);

    await transport.load();
    await transport.publish({
      emotion: 'missing',
      note: '今天有点想你。',
      has_photo: true,
    });
    await transport.removeMemory('card-1');
    await transport.cancelActive?.();

    expect(request).toHaveBeenNthCalledWith(1, '/api/v1/status-cards');
    expect(request).toHaveBeenNthCalledWith(2, '/api/v1/status-cards', {
      method: 'POST',
      body: JSON.stringify({
        emotion: 'missing',
        note: '今天有点想你。',
        has_photo: true,
      }),
    });
    expect(request).toHaveBeenNthCalledWith(
      3,
      '/api/v1/status-cards/memories/card-1',
      { method: 'DELETE' },
    );
    expect(request).toHaveBeenNthCalledWith(
      4,
      '/api/v1/status-cards/active',
      { method: 'DELETE' },
    );
  });
});
