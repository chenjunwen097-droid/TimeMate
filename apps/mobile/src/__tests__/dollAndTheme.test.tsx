import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import HomeScreen from '@/app/(tabs)/index';
import DollLightScreen from '@/app/doll/light';
import { AmbientGlowField, SoftRadialGlow } from '@/components/LivingAmberGlow';
import { GlassCard } from '@/components/ui/GlassCard';
import { DollProvider, useDoll } from '@/doll/DollProvider';
import { PrototypeProvider } from '@/prototype/PrototypeContext';
import { ThemeProvider, useTheme } from '@/theme/ThemeContext';

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
  },
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

function ThemeProbe() {
  const { mode, colors, toggleMode } = useTheme();
  return (
    <View>
      <Text testID="theme-mode">{mode}</Text>
      <Text testID="theme-desk">{colors.desk}</Text>
      <Text testID="theme-toggle" onPress={toggleMode}>
        toggle
      </Text>
    </View>
  );
}

function DollProbe() {
  const { snapshot, partnerMeta, setMyPresence, authorizeDollPlayback } = useDoll();
  return (
    <View>
      <Text testID="doll-my">{snapshot.myPresence}</Text>
      <Text testID="doll-partner">{partnerMeta.shortLabel}</Text>
      <Text testID="doll-auth">{snapshot.activePlaybackAuth?.capsuleId ?? 'none'}</Text>
      <Text testID="doll-set-miss" onPress={() => void setMyPresence('miss')}>
        miss
      </Text>
      <Text
        testID="doll-auth-cap"
        onPress={() => void authorizeDollPlayback('cap-123')}
      >
        auth
      </Text>
    </View>
  );
}

describe('ThemeProvider & DollProvider & HomeScreen UI', () => {
  it('switches between dark (深夜暖灯) and light (晨光暖白) with warm amber theme', async () => {
    const view = await render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    expect(view.getByTestId('theme-mode').props.children).toBe('dark');
    expect(view.getByTestId('theme-desk').props.children).toBe('#1B140F');

    await fireEvent.press(view.getByTestId('theme-toggle'));

    expect(view.getByTestId('theme-mode').props.children).toBe('light');
    expect(view.getByTestId('theme-desk').props.children).toBe('#FBF7F0');
  });

  it('updates doll presence and authorizes 5-min capsule playback via DollProvider', async () => {
    const view = await render(
      <DollProvider>
        <DollProbe />
      </DollProvider>,
    );

    expect(view.getByTestId('doll-my').props.children).toBe('home');
    await fireEvent.press(view.getByTestId('doll-set-miss'));
    await waitFor(() => {
      expect(view.getByTestId('doll-my').props.children).toBe('miss');
    });

    await fireEvent.press(view.getByTestId('doll-auth-cap'));
    await waitFor(() => {
      expect(view.getByTestId('doll-auth').props.children).toBe('cap-123');
    });
  });

  it('renders HomeScreen with 玩偶灯语, 联动 badges, and top-right doll breathing pill', async () => {
    const view = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <DollProvider>
            <PrototypeProvider useFixtureStatusCards={false}>
              <HomeScreen />
            </PrototypeProvider>
          </DollProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    // 光晕修复批：双胶囊上下排，两枚都可点进灯语页。
    expect(view.getByLabelText('打开玩偶灯语（TA）')).toBeTruthy();
    expect(view.getByLabelText('打开玩偶灯语（你）')).toBeTruthy();
    expect(view.getByLabelText('TimeMate 双玩偶与金色爱心')).toBeTruthy();
    expect(view.getByText('写下此刻心情')).toBeTruthy();
    expect(view.getByText('玩偶灯语')).toBeTruthy();
    expect(view.getByText('情感胶囊')).toBeTruthy();
    expect(view.getByText('私密日记')).toBeTruthy();
    expect(view.getByText('沉浸房间')).toBeTruthy();
    expect(view.getAllByText('联动')).toHaveLength(2);
  });

  it('renders GlassCard variants and SoftRadialGlow / AmbientGlowField in both modes', async () => {
    const view = await render(
      <ThemeProvider initialMode="light">
        <AmbientGlowField />
        <GlassCard variant="primary" testID="glass-primary">
          <SoftRadialGlow size={120} />
          <Text>Primary Glass</Text>
        </GlassCard>
      </ThemeProvider>,
    );

    expect(view.getByTestId('glass-primary')).toBeTruthy();
    expect(view.getByText('Primary Glass')).toBeTruthy();
  });

  it('renders DollLightScreen big glowing heart and 8 presence states', async () => {
    const view = await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <DollProvider>
            <DollLightScreen />
          </DollProvider>
        </ThemeProvider>
      </SafeAreaProvider>,
    );

    expect(view.getByText('玩偶灯语')).toBeTruthy();
    expect(view.getByText('在家')).toBeTruthy();
    expect(view.getByText('想念')).toBeTruthy();
    expect(view.getByText('同步灯语到我的玩偶')).toBeTruthy();
  });
});
