import { createPartnerStatusTransport } from '@/api/partnerStatus';

describe('partner status transport', () => {
  it('uses the current status resource for load, replace, and clear', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({ mine: null, partner: null })
      .mockResolvedValueOnce({
        user_id: 'user-alice',
        kind: 'reply_by',
        created_at: '2026-11-15T10:00:00Z',
        expires_at: '2026-11-15T11:00:00Z',
      })
      .mockResolvedValueOnce(undefined);
    const transport = createPartnerStatusTransport(request);

    await transport.load();
    await transport.set('reply_by', '2026-11-15T11:00:00Z');
    await transport.clear();

    expect(request).toHaveBeenNthCalledWith(1, '/api/v1/partner-status');
    expect(request).toHaveBeenNthCalledWith(2, '/api/v1/partner-status', {
      method: 'PUT',
      body: JSON.stringify({
        kind: 'reply_by',
        expires_at: '2026-11-15T11:00:00Z',
      }),
    });
    expect(request).toHaveBeenNthCalledWith(3, '/api/v1/partner-status', {
      method: 'DELETE',
    });
  });
});
