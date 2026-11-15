import { createUnderstandingFeedbackTransport } from '@/api/understandingFeedback';

describe('understanding feedback transport', () => {
  it('updates and withdraws a message latest state', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({
        message_id: 'message-1',
        receiver_id: 'user-bob',
        state: 'need_clarification',
        updated_at: '2026-11-15T10:01:00Z',
      })
      .mockResolvedValueOnce(undefined);
    const transport = createUnderstandingFeedbackTransport(request);

    await transport.set('message-1', 'need_clarification');
    await transport.withdraw('message-1');

    expect(request).toHaveBeenNthCalledWith(
      1,
      '/api/v1/messages/message-1/understanding-feedback',
      {
        method: 'PUT',
        body: JSON.stringify({ state: 'need_clarification' }),
      },
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/api/v1/messages/message-1/understanding-feedback',
      { method: 'DELETE' },
    );
  });
});
