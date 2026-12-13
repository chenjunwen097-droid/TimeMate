/** I20: font failure/timeout must never strand the splash overlay. */
export function resolveAppReady(input: {
  fontsLoaded: boolean;
  fontError?: unknown;
  fontTimedOut?: boolean;
}): boolean {
  return Boolean(input.fontsLoaded || input.fontError || input.fontTimedOut);
}
