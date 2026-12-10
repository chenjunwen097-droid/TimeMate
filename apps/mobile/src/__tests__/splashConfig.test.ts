import { colors, darkColors } from '@/theme';
import appConfig from '../../app.json';

function getSplashPluginBackgroundColor(): string | undefined {
  const plugins =
    (appConfig as unknown as { expo?: { plugins?: unknown[] } }).expo?.plugins ?? [];
  const entry = plugins.find(
    (plugin): plugin is [string, { backgroundColor?: string }] =>
      Array.isArray(plugin) && plugin[0] === 'expo-splash-screen',
  );
  return entry?.[1]?.backgroundColor;
}

describe('issue 05: native splash background matches JS launch overlay', () => {
  it('JS launch overlay uses the dark desk color (not the light one, not system-following)', () => {
    // LaunchSplashOverlay.tsx:136 与 _layout.tsx 的 rootStage/loading 都用静态 colors.desk；
    // colors 是 darkColors 的别名（theme.ts），与 ThemeContext 的用户主题无关。
    expect(colors.desk).toBe('#1B140F');
    expect(colors.desk).toBe(darkColors.desk);
    expect(colors.desk).not.toBe('#FBF7F0');
  });

  it('expo-splash-screen plugin backgroundColor equals the dark desk color', () => {
    // 原生闪屏窗口底色必须与 JS 启动遮罩同色，否则冷启动时会出现矩形残影跳变。
    expect(getSplashPluginBackgroundColor()).toBe(darkColors.desk);
  });
});
