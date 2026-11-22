import { NativeModules, Platform, TurboModuleRegistry } from 'react-native';

interface NativeClipboardModule {
  setString?: (content: string) => void;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard?.writeText
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
    const turbo = TurboModuleRegistry.get('Clipboard') as NativeClipboardModule | null;
    if (turbo?.setString) {
      turbo.setString(text);
      return true;
    }
    const legacy = (NativeModules as { Clipboard?: NativeClipboardModule }).Clipboard;
    if (legacy?.setString) {
      legacy.setString(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
