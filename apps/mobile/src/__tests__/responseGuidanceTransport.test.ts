import { createResponseGuidanceTransport } from '@/api/responseGuidance';

describe('response guidance transport', () => {
  it('uses the private guidance and check endpoints without sending a message', async () => {
    const request = jest
      .fn()
      .mockResolvedValueOnce({
        source_message_id: 'message-1',
        guidance: {
          empathy: '先接住感受',
          listening: '留一点空间',
          action: '约定下一步',
        },
        context: {
          observations: ['观察'],
          guesses: ['不确定'],
        },
      })
      .mockResolvedValueOnce({
        emotion_acknowledged: true,
        facts_and_guesses_distinguished: true,
        clear_next_step: true,
      });
    const transport = createResponseGuidanceTransport(request);

    await transport.generate('message-1');
    await transport.check('message-1', '我改过的回应草稿');

    expect(request).toHaveBeenNthCalledWith(
      1,
      '/api/v1/messages/message-1/response-guidance',
      { method: 'POST' },
    );
    expect(request).toHaveBeenNthCalledWith(
      2,
      '/api/v1/messages/message-1/response-guidance/check',
      {
        method: 'POST',
        body: JSON.stringify({ draft: '我改过的回应草稿' }),
      },
    );
    expect(request).not.toHaveBeenCalledWith('/api/v1/messages', expect.anything());
  });
});
