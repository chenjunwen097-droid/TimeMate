import { fireEvent, render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import {
  AdaptiveStatusPhoto,
  clampPhotoAspectRatio,
} from '@/components/AdaptiveStatusPhoto';

describe('AdaptiveStatusPhoto', () => {
  it('clamps extreme image aspect ratios into a balanced polaroid range', () => {
    expect(clampPhotoAspectRatio(300, 400)).toBe(0.75);
    expect(clampPhotoAspectRatio(400, 400)).toBe(1);
    expect(clampPhotoAspectRatio(1600, 1000)).toBe(1.6);
    expect(clampPhotoAspectRatio(200, 800)).toBe(0.75);
    expect(clampPhotoAspectRatio(1600, 400)).toBe(1.65);
    expect(clampPhotoAspectRatio(0, 100)).toBeCloseTo(4 / 3, 4);
  });

  it('adapts container aspectRatio on image load and renders with resizeMode cover', async () => {
    const screen = await render(
      <AdaptiveStatusPhoto
        uri="https://example.com/portrait.jpg"
        accessibilityLabel="状态卡片大图"
        maxHeight={340}
        borderRadius={18}
      />,
    );

    const image = screen.getByLabelText('状态卡片大图');
    expect(image.props.resizeMode).toBe('cover');

    await fireEvent(image, 'load', {
      nativeEvent: { source: { width: 900, height: 1200 } },
    });

    const container = screen.getByTestId('adaptive-status-photo-frame');
    expect(StyleSheet.flatten(container.props.style).aspectRatio).toBe(0.75);
    expect(StyleSheet.flatten(container.props.style).maxHeight).toBe(340);
  });
});
