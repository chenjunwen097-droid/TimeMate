type VoicePlayer = {
  pause: () => void;
  play: () => void;
  replace: (source: string) => void;
};

type VoiceStatus = {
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
  const status = usePlayerStatus(player as never) as VoiceStatus;
  return { player, status };
}
