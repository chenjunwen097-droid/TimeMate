import { useEffect, useMemo, useState } from 'react';

export type VoicePlayer = {
  pause: () => void;
  play: () => void;
  replace: (source: string) => void;
};

export type VoiceStatus = {
  currentTime: number;
  didJustFinish: boolean;
  duration: number;
  playing: boolean;
};

const unavailablePlayer: VoicePlayer = {
  pause: () => undefined,
  play: () => undefined,
  replace: () => undefined,
};

const unavailableStatus: VoiceStatus = {
  currentTime: 0,
  didJustFinish: false,
  duration: 0,
  playing: false,
};

type ExpoAudioModule = typeof import('expo-audio');

const expoAudio = (() => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-audio') as ExpoAudioModule;
  } catch {
    return null;
  }
})();

const usePlayer = expoAudio?.useAudioPlayer ?? (() => unavailablePlayer);
const usePlayerStatus =
  expoAudio?.useAudioPlayerStatus ?? (() => unavailableStatus);

export function useVoicePlayback(): {
  player: VoicePlayer;
  status: VoiceStatus;
} {
  const player = usePlayer() as VoicePlayer;
  const rawStatus = usePlayerStatus(player as never) as VoiceStatus;
  const status = useMemo(
    () => ({
      currentTime: rawStatus.currentTime,
      didJustFinish: rawStatus.didJustFinish,
      duration: rawStatus.duration,
      playing: rawStatus.playing,
    }),
    [
      rawStatus.currentTime,
      rawStatus.didJustFinish,
      rawStatus.duration,
      rawStatus.playing,
    ],
  );
  return useMemo(() => ({ player, status }), [player, status]);
}

export function VoicePlaybackBridge({
  onChange,
}: {
  onChange: (playback: { player: VoicePlayer; status: VoiceStatus }) => void;
}) {
  const playback = useVoicePlayback();
  useEffect(() => {
    onChange(playback);
  }, [onChange, playback]);
  return null;
}

export function useDeferredVoicePlayback(ready: boolean): {
  player: VoicePlayer;
  status: VoiceStatus;
  onPlaybackChange: (playback: { player: VoicePlayer; status: VoiceStatus }) => void;
  ready: boolean;
} {
  const [state, setState] = useState<{
    player: VoicePlayer;
    status: VoiceStatus;
  }>({
    player: unavailablePlayer,
    status: unavailableStatus,
  });
  return {
    ...state,
    onPlaybackChange: setState,
    ready,
  };
}
