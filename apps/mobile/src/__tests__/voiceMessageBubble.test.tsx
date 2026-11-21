import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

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

  it('uses ~2/5 screen width and matches single-line text message bubble height and corners', async () => {
    const mineScreen = await render(
      <VoiceMessageBubble
        durationMs={3000}
        mine
        progress={0}
        playing={false}
        onPress={jest.fn()}
      />,
    );
    const mineStyle = StyleSheet.flatten(
      mineScreen.getByLabelText('播放语音 3 秒').props.style,
    );
    expect(mineStyle.width).toBeGreaterThanOrEqual(150);
    expect(mineStyle.width).toBeLessThanOrEqual(225);
    expect(mineStyle.height).toBe(46);
    expect(mineStyle.borderRadius).toBe(20);
    expect(mineStyle.borderBottomRightRadius).toBe(7);

    const partnerScreen = await render(
      <VoiceMessageBubble
        durationMs={3000}
        mine={false}
        progress={0}
        playing={false}
        onPress={jest.fn()}
      />,
    );
    const partnerStyle = StyleSheet.flatten(
      partnerScreen.getByLabelText('播放语音 3 秒').props.style,
    );
    expect(partnerStyle.height).toBe(46);
    expect(partnerStyle.borderRadius).toBe(20);
    expect(partnerStyle.borderBottomLeftRadius).toBe(7);
  });
});
