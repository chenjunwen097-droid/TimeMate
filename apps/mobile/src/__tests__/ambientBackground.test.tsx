import { render } from '@testing-library/react-native';

import { AmbientBackground } from '@/components/AmbientBackground';
import { ThemeProvider } from '@/theme/ThemeContext';

describe('AmbientBackground (§五.1)', () => {
  it('renders the full-screen ambient layer in dark mode', async () => {
    const view = await render(
      <ThemeProvider initialMode="dark">
        <AmbientBackground />
      </ThemeProvider>,
    );
    const node = view.getByTestId('ambient-background');
    expect(node).toBeTruthy();
    expect(node.props.pointerEvents).toBe('none');
  });

  it('renders the full-screen ambient layer in light mode', async () => {
    const view = await render(
      <ThemeProvider initialMode="light">
        <AmbientBackground />
      </ThemeProvider>,
    );
    expect(view.getByTestId('ambient-background')).toBeTruthy();
  });
});
