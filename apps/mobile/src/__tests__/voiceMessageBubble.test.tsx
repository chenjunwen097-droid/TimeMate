import { fireEvent, render } from '@testing-library/react-native';

import { VoiceMessageBubble } from '@/messages/components/VoiceMessageBubble';

describe('VoiceMessageBubble', () => {
  it('renders duration and starts playback in the app', async () => {
    const onPress = jest.fn();
    const screen = await render(
      <VoiceMessageBubble
        durationMs={3200}
        mine={false}
        progress={0}
        playing={false}
        onPress={onPress}
      />,
    );

    expect(screen.getByText('3″')).toBeTruthy();
    expect(screen.getByLabelText('播放语音 3 秒')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('播放语音 3 秒'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('shows the playing state and progress while audio is active', async () => {
    const screen = await render(
      <VoiceMessageBubble
        durationMs={4000}
        mine
        progress={0.5}
        playing
        onPress={jest.fn()}
      />,
    );

    expect(screen.getByLabelText('暂停语音')).toBeTruthy();
    expect(screen.getByTestId('voice-progress').props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ width: '50%' }),
      ]),
    );
  });
});
