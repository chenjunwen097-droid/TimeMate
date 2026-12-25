let generation = 0;

export function getSessionGeneration(): number {
  return generation;
}

export function advanceSessionGeneration(): void {
  generation += 1;
}

export function captureSession(): () => boolean {
  const startedIn = generation;
  return () => generation === startedIn;
}
