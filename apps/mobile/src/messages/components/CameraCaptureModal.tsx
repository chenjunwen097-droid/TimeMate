import { Ionicons } from '@expo/vector-icons';
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraType,
} from 'expo-camera';
import { File } from 'expo-file-system';
import { VideoView, useVideoPlayer } from 'expo-video';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { LocalMediaAsset } from '@/messages/attachments';
import {
  CAMERA_MAX_VIDEO_SECONDS,
  cameraMediaFromCapture,
} from '@/messages/cameraMedia';
import { colors, fonts, radius, spacing } from '@/theme';

const VIDEO_HOLD_MS = 280;

export function CameraCaptureModal({
  visible,
  onClose,
  onCaptured,
}: {
  visible: boolean;
  onClose: () => void;
  onCaptured: (asset: LocalMediaAsset) => Promise<void> | void;
}) {
  return visible ? (
    <CameraCaptureDialog
      visible={visible}
      onClose={onClose}
      onCaptured={onCaptured}
    />
  ) : null;
}

function CameraCaptureDialog({
  visible,
  onClose,
  onCaptured,
}: {
  visible: boolean;
  onClose: () => void;
  onCaptured: (asset: LocalMediaAsset) => Promise<void> | void;
}) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [micPermission, requestMicPermission] = useMicrophonePermissions();
  const cameraRef = useRef<CameraView | null>(null);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const holdingRef = useRef(false);
  const recordingRef = useRef(false);
  const recordingStartedAt = useRef<number | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [facing, setFacing] = useState<CameraType>('back');
  const [captureMode, setCaptureMode] = useState<'picture' | 'video'>('picture');
  const [recording, setRecording] = useState(false);
  const [recordingElapsedMs, setRecordingElapsedMs] = useState(0);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [captured, setCaptured] = useState<LocalMediaAsset | null>(null);
  const [busy, setBusy] = useState(false);

  const clearRecordingTimer = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    } else if (
      permission?.granted &&
      micPermission &&
      !micPermission.granted &&
      micPermission.canAskAgain
    ) {
      void requestMicPermission();
    }
  }, [
    micPermission,
    permission,
    requestMicPermission,
    requestPermission,
    visible,
  ]);

  useEffect(
    () => () => {
      holdingRef.current = false;
      if (holdTimer.current) clearTimeout(holdTimer.current);
      clearRecordingTimer();
      if (recordingRef.current) cameraRef.current?.stopRecording();
    },
    [clearRecordingTimer],
  );

  const finishVideo = (uri: string, durationMs: number) => {
    clearRecordingTimer();
    recordingRef.current = false;
    recordingStartedAt.current = null;
    setRecording(false);
    setRecordingElapsedMs(0);
    setRecordingSeconds(0);
    setCaptureMode('picture');
    setCaptured(
      cameraMediaFromCapture({
        kind: 'video',
        uri,
        fileName: uri.split('/').pop() ?? 'camera-video.mp4',
        durationMs,
        sizeBytes: new File(uri).size ?? 1,
      }),
    );
  };

  const startVideo = async () => {
    if (
      !cameraReady ||
      recordingRef.current ||
      !cameraRef.current ||
      !holdingRef.current
    ) {
      return;
    }
    setCaptureMode('video');
    recordingRef.current = true;
    recordingStartedAt.current = Date.now();
    setRecording(true);
    setRecordingElapsedMs(0);
    setRecordingSeconds(0);
    clearRecordingTimer();
    recordingTimerRef.current = setInterval(() => {
      if (!recordingRef.current || !recordingStartedAt.current) return;
      const elapsed = Math.min(
        CAMERA_MAX_VIDEO_SECONDS * 1000,
        Date.now() - recordingStartedAt.current,
      );
      setRecordingElapsedMs(elapsed);
      setRecordingSeconds(
        Math.min(CAMERA_MAX_VIDEO_SECONDS, Math.floor(elapsed / 1000)),
      );
    }, 100);

    await new Promise((resolve) => setTimeout(resolve, 180));
    if (!holdingRef.current || !cameraRef.current) {
      clearRecordingTimer();
      recordingRef.current = false;
      recordingStartedAt.current = null;
      setRecording(false);
      setRecordingElapsedMs(0);
      setRecordingSeconds(0);
      setCaptureMode('picture');
      return;
    }

    const runRecord = async () =>
      cameraRef.current?.recordAsync({
        maxDuration: CAMERA_MAX_VIDEO_SECONDS,
        progressUpdateInterval: 0.25,
      });

    try {
      let result = await runRecord().catch(async (error: unknown) => {
        if (!holdingRef.current || !cameraRef.current) throw error;
        await new Promise((resolve) => setTimeout(resolve, 180));
        if (!holdingRef.current || !cameraRef.current) throw error;
        return runRecord();
      });
      if (!result) {
        clearRecordingTimer();
        recordingRef.current = false;
        recordingStartedAt.current = null;
        setRecording(false);
        setRecordingElapsedMs(0);
        setRecordingSeconds(0);
        setCaptureMode('picture');
        return;
      }
      const duration = recordingStartedAt.current
        ? Date.now() - recordingStartedAt.current
        : CAMERA_MAX_VIDEO_SECONDS * 1000;
      finishVideo(
        result.uri,
        Math.min(duration, CAMERA_MAX_VIDEO_SECONDS * 1000),
      );
    } catch {
      clearRecordingTimer();
      recordingRef.current = false;
      recordingStartedAt.current = null;
      setRecording(false);
      setRecordingElapsedMs(0);
      setRecordingSeconds(0);
      setCaptureMode('picture');
    }
  };

  const takePhoto = async () => {
    if (!cameraReady || busy || !cameraRef.current) return;
    setCaptureMode('picture');
    await new Promise((resolve) => setTimeout(resolve, 40));
    setBusy(true);
    try {
      const picture = await cameraRef.current.takePictureAsync({ quality: 0.88 });
      if (!picture) return;
      setCaptured(
        cameraMediaFromCapture({
          kind: 'image',
          uri: picture.uri,
          fileName: picture.uri.split('/').pop() ?? 'camera-photo.jpg',
          sizeBytes: new File(picture.uri).size ?? 1,
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePressIn = () => {
    if (!cameraReady || busy || recordingRef.current) return;
    holdingRef.current = true;
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      void startVideo();
    }, VIDEO_HOLD_MS);
  };

  const handlePressOut = () => {
    holdingRef.current = false;
    if (holdTimer.current) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
      void takePhoto();
      return;
    }
    if (recordingRef.current) cameraRef.current?.stopRecording();
  };

  const close = () => {
    holdingRef.current = false;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    clearRecordingTimer();
    if (recordingRef.current) cameraRef.current?.stopRecording();
    onClose();
  };

  const sendCaptured = async () => {
    if (!captured || busy) return;
    setBusy(true);
    try {
      await onCaptured(captured);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const progress = recording
    ? Math.max(
        0,
        Math.min(1, recordingElapsedMs / (CAMERA_MAX_VIDEO_SECONDS * 1000)),
      )
    : 0;
  const rightRingRotate = -135 + Math.min(progress, 0.5) * 360;
  const leftRingRotate = -135 + Math.max(0, progress - 0.5) * 360;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={close}
    >
      <View style={styles.root}>
        {permission === null ? (
          <CenteredState>
            <ActivityIndicator color={colors.white} />
            <Text style={styles.stateText}>正在准备相机…</Text>
          </CenteredState>
        ) : !permission.granted ? (
          <CenteredState>
            <Ionicons name="camera-outline" size={36} color={colors.white} />
            <Text style={styles.stateTitle}>需要相机权限</Text>
            <Text style={styles.stateText}>
              打开相机权限后，才能拍摄照片或按住录制视频。
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (permission.canAskAgain) void requestPermission();
                else void Linking.openSettings();
              }}
              style={styles.permissionButton}
            >
              <Text style={styles.permissionButtonText}>
                {permission.canAskAgain ? '允许使用相机' : '去系统设置'}
              </Text>
            </Pressable>
          </CenteredState>
        ) : captured ? (
          <View style={styles.preview}>
            {captured.kind === 'image' ? (
              <Image
                accessibilityLabel="照片预览"
                source={{ uri: captured.uri }}
                resizeMode="contain"
                style={StyleSheet.absoluteFill}
              />
            ) : (
              <VideoPreview uri={captured.uri} />
            )}
            <View style={[styles.previewTop, { paddingTop: insets.top + spacing.x2 }]}>
              <IconCircle label="关闭预览" icon="close" onPress={close} />
            </View>
            <View style={[styles.previewBottom, { paddingBottom: insets.bottom + spacing.x4 }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setCameraReady(false);
                  setCaptured(null);
                }}
                style={styles.retakeButton}
              >
                <Text style={styles.retakeText}>重拍</Text>
              </Pressable>
              <Pressable
                accessibilityLabel="发送拍摄内容"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => void sendCaptured()}
                style={styles.sendCaptured}
              >
                {busy ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Ionicons name="paper-plane" size={21} color={colors.white} />
                )}
              </Pressable>
            </View>
          </View>
        ) : (
          <>
            <CameraView
              ref={cameraRef}
              facing={facing}
              mode={captureMode}
              mute={!micPermission?.granted}
              onCameraReady={() => setCameraReady(true)}
              onRecordingProgress={(event) => {
                const raw = event.duration ?? 0;
                const progressMs =
                  raw <= CAMERA_MAX_VIDEO_SECONDS + 1 ? raw * 1000 : raw;
                const clampedMs = Math.min(
                  CAMERA_MAX_VIDEO_SECONDS * 1000,
                  Math.max(0, progressMs),
                );
                setRecordingElapsedMs((current) => Math.max(current, clampedMs));
                setRecordingSeconds((current) =>
                  Math.max(
                    current,
                    Math.min(
                      CAMERA_MAX_VIDEO_SECONDS,
                      Math.floor(clampedMs / 1000),
                    ),
                  ),
                );
              }}
              style={StyleSheet.absoluteFill}
            />
            <View
              style={[
                styles.cameraBottom,
                { paddingBottom: insets.bottom + spacing.x4 },
              ]}
            >
              {recording ? (
                <View style={styles.recordingPill}>
                  <View style={styles.recordingDot} />
                  <Text style={styles.recordingText}>
                    {recordingSeconds}s / {CAMERA_MAX_VIDEO_SECONDS}s
                  </Text>
                </View>
              ) : (
                <Text style={styles.captureHint}>点击拍照 · 按住录像</Text>
              )}
              <View
                accessibilityLabel="相机底部控制栏"
                style={styles.bottomControls}
              >
                <IconCircle label="关闭相机" icon="close" onPress={close} />
                <View style={styles.shutterWrap}>
                  <View
                    accessibilityLabel="录像进度"
                    accessibilityValue={{
                      min: 0,
                      max: CAMERA_MAX_VIDEO_SECONDS,
                      now: recordingSeconds,
                    }}
                    pointerEvents="none"
                    style={styles.progressRingTrack}
                  >
                    {recording ? (
                      <>
                        <View style={styles.progressHalfRight}>
                          <View
                            style={[
                              styles.progressArcRight,
                              { transform: [{ rotate: `${rightRingRotate}deg` }] },
                            ]}
                          />
                        </View>
                        <View style={styles.progressHalfLeft}>
                          <View
                            style={[
                              styles.progressArcLeft,
                              { transform: [{ rotate: `${leftRingRotate}deg` }] },
                            ]}
                          />
                        </View>
                      </>
                    ) : null}
                  </View>
                  <Pressable
                    accessibilityLabel="拍照或按住录像"
                    accessibilityRole="button"
                    disabled={!cameraReady || busy}
                    onPressIn={handlePressIn}
                    onPressOut={handlePressOut}
                    style={({ pressed }) => [
                      styles.shutterOuter,
                      recording && styles.shutterRecording,
                      pressed && styles.shutterPressed,
                    ]}
                  >
                    <View
                      style={[
                        styles.shutterInner,
                        recording && styles.shutterInnerRecording,
                      ]}
                    />
                  </Pressable>
                </View>
                <IconCircle
                  label="切换前后摄像头"
                  icon="camera-reverse-outline"
                  disabled={recording}
                  onPress={() =>
                    setFacing((current) =>
                      current === 'back' ? 'front' : 'back',
                    )
                  }
                />
              </View>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.play();
  });

  return (
    <VideoView
      accessibilityLabel="视频预览"
      contentFit="contain"
      nativeControls
      player={player}
      style={StyleSheet.absoluteFill}
    />
  );
}

function CenteredState({ children }: { children: React.ReactNode }) {
  return <View style={styles.centered}>{children}</View>;
}

function IconCircle({
  label,
  icon,
  disabled = false,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.iconCircle, disabled && { opacity: 0.4 }]}
    >
      <Ionicons name={icon} size={27} color={colors.white} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#111019',
  },
  centered: {
    flex: 1,
    paddingHorizontal: spacing.x7,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.x3,
    backgroundColor: '#111019',
  },
  stateTitle: {
    color: colors.white,
    fontFamily: fonts.display,
    fontSize: 22,
    fontWeight: '700',
  },
  stateText: {
    color: 'rgba(255,255,255,0.76)',
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
  },
  permissionButton: {
    minHeight: 46,
    marginTop: spacing.x2,
    paddingHorizontal: spacing.x5,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lavender,
  },
  permissionButtonText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,13,25,0.42)',
  },
  recordingPill: {
    minHeight: 34,
    paddingHorizontal: spacing.x3,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x1,
    backgroundColor: 'rgba(15,13,25,0.58)',
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF5A70',
  },
  recordingText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  cameraBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.x6,
    alignItems: 'center',
    gap: spacing.x3,
  },
  bottomControls: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  captureHint: {
    color: 'rgba(255,255,255,0.74)',
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  shutterWrap: {
    width: 90,
    height: 90,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRingTrack: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  progressHalfRight: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 45,
    height: 90,
    overflow: 'hidden',
  },
  progressHalfLeft: {
    position: 'absolute',
    top: -4,
    left: -4,
    width: 45,
    height: 90,
    overflow: 'hidden',
  },
  progressArcRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 4,
    borderTopColor: '#FF5A70',
    borderRightColor: '#FF5A70',
    borderBottomColor: 'transparent',
    borderLeftColor: 'transparent',
  },
  progressArcLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 4,
    borderTopColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#FF5A70',
    borderLeftColor: '#FF5A70',
  },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    padding: 5,
    borderWidth: 3,
    borderColor: colors.white,
  },
  shutterRecording: {
    borderColor: 'rgba(255,255,255,0.75)',
  },
  shutterPressed: {
    transform: [{ scale: 0.94 }],
  },
  shutterInner: {
    flex: 1,
    borderRadius: 34,
    backgroundColor: colors.lavender,
  },
  shutterInnerRecording: {
    borderRadius: 16,
    margin: 10,
    backgroundColor: '#FF5A70',
  },
  preview: {
    flex: 1,
    backgroundColor: '#08070C',
  },
  previewTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingHorizontal: spacing.x4,
  },
  previewBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: spacing.x5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  retakeButton: {
    minHeight: 44,
    paddingHorizontal: spacing.x4,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15,13,25,0.58)',
  },
  retakeText: {
    color: colors.white,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  sendCaptured: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.lavender,
  },
});
