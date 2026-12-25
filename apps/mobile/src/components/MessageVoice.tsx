import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { captureSession } from '../auth/sessionGeneration';
import { signMessageMedia } from '../transport/messageMedia';
import { useThemeTokens } from '../theme';
import { SecondaryButton } from './Buttons';
import { CapsuleAudioPlayer } from './CapsuleAudioPlayer';

interface MessageVoiceProps {
  messageId: string;
  uri?: string | null;
  durationSec?: number | null;
  label: string;
}

export function MessageVoice({ messageId, uri, durationSec, label }: MessageVoiceProps) {
  if (uri) return <CapsuleAudioPlayer uri={uri} durationSec={durationSec} label={label} />;
  return <RemoteVoice key={messageId} messageId={messageId} durationSec={durationSec} label={label} />;
}

function RemoteVoice({ messageId, durationSec, label }: Omit<MessageVoiceProps, 'uri'>) {
  const tokens = useThemeTokens();
  const [audio, setAudio] = useState<{ uri: string; renewAt: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const load = async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    setAudio(null);
    const isCurrent = captureSession();
    // Renew before the 120 s server expiry when resuming or replaying.
    const renewAt = Date.now() + 110_000;
    try {
      const uri = await signMessageMedia(messageId);
      if (mounted.current && isCurrent()) setAudio({ uri, renewAt });
    } catch {
      if (mounted.current && isCurrent()) setFailed(true);
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  if (audio) {
    return (
      <CapsuleAudioPlayer
        uri={audio.uri}
        label={label}
        durationSec={durationSec}
        autoPlay
        onBeforePlay={() => {
          if (Date.now() < audio.renewAt) return true;
          void load();
          return false;
        }}
        onPlaybackError={() => {
          setAudio(null);
          setFailed(true);
        }}
      />
    );
  }
  return (
    <View>
      {failed ? (
        <Text accessibilityRole="alert" style={{ color: tokens.textSecondary }}>暂时无法播放原声。</Text>
      ) : null}
      <SecondaryButton
        compact
        label={busy ? '正在加载原声…' : failed ? '重试原声' : label}
        disabled={busy}
        onPress={() => void load()}
      />
    </View>
  );
}
