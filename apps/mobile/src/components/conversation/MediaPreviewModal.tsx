import { useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, StyleSheet, Text, View } from 'react-native';
import { VideoView, useVideoPlayer } from 'expo-video';
import type { ChatMessage } from '../../state/partnerChat';
import { X } from 'lucide-react-native';
import { useThemeTokens } from '../../theme';
import { captureSession } from '../../auth/sessionGeneration';
import { signMessageMedia } from '../../transport/messageMedia';
import { IconButton, SecondaryButton } from '../Buttons';

export interface MediaPreviewModalProps {
  message: ChatMessage | null;
  onClose: () => void;
}

function VideoPreview({ uri, onError }: { uri: string; onError: () => void }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = false;
    instance.play();
  });
  useEffect(() => {
    const listener = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    if (player.status === 'error') onError();
    return () => listener.remove();
  }, [player, onError]);
  return (
    <VideoView
      player={player}
      style={styles.video}
      contentFit="contain"
      nativeControls
    />
  );
}

/** Fullscreen image/video preview for rich-media bubbles. */
export function MediaPreviewModal({ message, onClose }: MediaPreviewModalProps) {
  if (!message || message.recalledAt) return null;
  return <MediaPreview key={message.id} message={message} onClose={onClose} />;
}

function MediaPreview({ message, onClose }: { message: ChatMessage; onClose: () => void }) {
  const tokens = useThemeTokens();
  const isVideo = message.messageType === 'video';
  const isFile = message.messageType === 'file';
  const [attempt, setAttempt] = useState(0);
  const [preview, setPreview] = useState<{ uri?: string; error?: true }>(() =>
    !isFile && message.mediaUrl ? { uri: message.mediaUrl } : {},
  );
  const fileRequest = useRef(false);
  const mounted = useRef(true);
  const [fileBusy, setFileBusy] = useState(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (isFile || (message.mediaUrl && attempt === 0)) return;
    let active = true;
    void signMessageMedia(message.id).then(
      (uri) => { if (active) setPreview({ uri }); },
      () => { if (active) setPreview({ error: true }); },
    );
    return () => { active = false; };
  }, [attempt, isFile, message.id, message.mediaUrl]);

  const downloadFile = async () => {
    if (fileRequest.current) return;
    fileRequest.current = true;
    setFileBusy(true);
    setPreview({});
    const isCurrent = captureSession();
    try {
      const uri = await signMessageMedia(message.id);
      if (mounted.current && isCurrent()) await Linking.openURL(uri);
    } catch {
      if (mounted.current && isCurrent()) setPreview({ error: true });
    } finally {
      fileRequest.current = false;
      if (mounted.current) setFileBusy(false);
    }
  };
  const showError = () => setPreview({ error: true });

  return (
    <Modal
      visible
      transparent={false}
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <View style={styles.headerRow}>
          <Text style={styles.headerText}>{isFile ? '文件' : isVideo ? '视频' : '图片'}</Text>
          <IconButton icon={X} label="关闭预览" size={32} onPress={onClose} />
        </View>
        {isFile ? (
          <View style={styles.emptyWrap}>
            {preview.error ? (
              <Text accessibilityRole="alert" style={[styles.emptyText, { color: tokens.textSecondary }]}>
                暂时无法下载，请重试。
              </Text>
            ) : null}
            <SecondaryButton
              label={fileBusy ? '正在准备下载…' : '下载文件'}
              disabled={fileBusy}
              onPress={() => void downloadFile()}
            />
          </View>
        ) : preview.uri && isVideo ? (
          <VideoPreview uri={preview.uri} onError={showError} />
        ) : preview.uri ? (
          <Image
            source={{ uri: preview.uri }}
            style={styles.image}
            resizeMode="contain"
            onError={showError}
          />
        ) : (
          <View style={styles.emptyWrap}>
            <Text style={[styles.emptyText, { color: tokens.textSecondary }]}>
              {preview.error ? '暂时无法加载该媒体文件。' : '正在加载…'}
            </Text>
            {preview.error ? (
              <SecondaryButton label="重试" onPress={() => {
                setPreview({});
                setAttempt((previous) => previous + 1);
              }} />
            ) : null}
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
    paddingTop: 48,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  headerText: { color: '#FFF9EE', fontSize: 16, fontWeight: '700' },
  image: { flex: 1, width: '100%' },
  video: { flex: 1, width: '100%' },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 32,
  },
  emptyText: { fontSize: 13, lineHeight: 20, textAlign: 'center' },
});
