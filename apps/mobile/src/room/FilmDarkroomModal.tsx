import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import type { FilmFrame, FilmRoll } from '@/api/room';
import { assignSharedValue } from '@/components/keyboardSync';
import { fonts, spacing, ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

interface FilmDarkroomModalProps {
  visible: boolean;
  paired: boolean;
  rolls: FilmRoll[];
  onClose: () => void;
  onDevelopPrint: (frame: FilmFrame) => Promise<void>;
  onImportManualPhoto?: (asset: {
    uri: string;
    mimeType: string;
    fileName: string;
    fileSize: number;
  }) => Promise<void>;
}

const SPROCKETS = [0, 1, 2, 3, 4, 5, 6];

export function FilmDarkroomModal({
  visible,
  paired,
  rolls,
  onClose,
  onDevelopPrint,
  onImportManualPhoto,
}: FilmDarkroomModalProps) {
  const { colors: themeColors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const [activeRollIndex, setActiveRollIndex] = useState(0);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [developing, setDeveloping] = useState(false);
  const [importing, setImporting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isHeldToLight, setIsHeldToLight] = useState(false);

  const reveal = useSharedValue(0);
  const liftY = useSharedValue(0);
  const developOpacity = useSharedValue(0);

  const activeRoll = rolls[activeRollIndex] ?? rolls[0] ?? null;
  const activeFrames = useMemo(() => activeRoll?.frames ?? [], [activeRoll]);
  const selectedFrame = useMemo(
    () => activeFrames.find((f) => f.id === selectedFrameId) ?? activeFrames[0] ?? null,
    [activeFrames, selectedFrameId],
  );

  const resetFrameLight = () => {
    assignSharedValue(reveal, withTiming(0, { duration: 180 }));
    assignSharedValue(liftY, withSpring(0, { damping: 18, stiffness: 180 }));
    setIsHeldToLight(false);
    setStatusMessage(null);
  };

  const handleClose = () => {
    assignSharedValue(reveal, 0);
    assignSharedValue(liftY, 0);
    assignSharedValue(developOpacity, 0);
    setDeveloping(false);
    setIsHeldToLight(false);
    setStatusMessage(null);
    onClose();
  };

  const liftGesture = useMemo(
    () =>
      Gesture.Pan()
        .onUpdate((e) => {
          const clampedUp = Math.max(-110, Math.min(0, e.translationY));
          assignSharedValue(liftY, clampedUp);
          const progress = Math.min(1, Math.max(0, -clampedUp / 88));
          assignSharedValue(reveal, progress);
          if (progress > 0.65) {
            runOnJS(setIsHeldToLight)(true);
          } else {
            runOnJS(setIsHeldToLight)(false);
          }
        })
        .onEnd(() => {
          if (reveal.value > 0.55) {
            assignSharedValue(reveal, withTiming(1, { duration: 220 }));
            assignSharedValue(liftY, withSpring(-76, { damping: 16, stiffness: 160 }));
            runOnJS(setIsHeldToLight)(true);
          } else {
            assignSharedValue(reveal, withTiming(0, { duration: 220 }));
            assignSharedValue(liftY, withSpring(0, { damping: 16, stiffness: 180 }));
            runOnJS(setIsHeldToLight)(false);
          }
        }),
    [liftY, reveal],
  );

  const toggleHoldToLight = () => {
    const next = !isHeldToLight;
    setIsHeldToLight(next);
    assignSharedValue(
      reveal,
      withTiming(next ? 1 : 0, {
        duration: 360,
        easing: Easing.out(Easing.cubic),
      }),
    );
    assignSharedValue(liftY, withSpring(next ? -56 : 0, { damping: 18, stiffness: 170 }));
  };

  const handleDevelop = async () => {
    if (!selectedFrame || developing) return;
    setDeveloping(true);
    setStatusMessage('暗房安全灯显影中…');
    assignSharedValue(developOpacity, 0);
    assignSharedValue(
      developOpacity,
      withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.quad) }),
    );
    try {
      await new Promise((resolve) => setTimeout(resolve, 950));
      await onDevelopPrint(selectedFrame);
      setStatusMessage('已用木夹子挂上房间晾片墙');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : '冲印失败，请稍后重试');
    } finally {
      setDeveloping(false);
    }
  };

  const handlePickPhoto = async () => {
    if (!onImportManualPhoto || importing) return;
    setImporting(true);
    setStatusMessage(null);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (result.canceled || !result.assets?.[0]) {
        return;
      }
      const asset = result.assets[0];
      await onImportManualPhoto({
        uri: asset.uri,
        mimeType: asset.mimeType || 'image/jpeg',
        fileName: asset.fileName || `film-${Date.now()}.jpg`,
        fileSize: asset.fileSize || 1024 * 256,
      });
      setStatusMessage('已导入并冲印上墙');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : '导入照片失败');
    } finally {
      setImporting(false);
    }
  };

  const liftedFrameStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: liftY.value },
      { scale: interpolate(reveal.value, [0, 1], [0.96, 1.03]) },
    ],
  }));

  const positiveLayerStyle = useAnimatedStyle(() => ({
    opacity: reveal.value,
  }));

  const negativeLayerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(reveal.value, [0, 1], [1, 0]),
  }));

  const lightHaloStyle = useAnimatedStyle(() => ({
    opacity: interpolate(reveal.value, [0, 1], [0.22, 0.88]),
    transform: [{ scale: interpolate(reveal.value, [0, 1], [0.85, 1.18]) }],
  }));

  const darkroomGlowStyle = useAnimatedStyle(() => ({
    opacity: developing ? interpolate(developOpacity.value, [0, 0.5, 1], [0.75, 0.45, 0]) : 0,
  }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>暗房胶片盒</Text>
              <Text style={styles.subtitle}>拉出底片，向上举到暖灯下显影冲印</Text>
            </View>
            <View style={styles.headerActions}>
              {paired && onImportManualPhoto ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={handlePickPhoto}
                  disabled={importing}
                  style={styles.importBtn}
                >
                  {importing ? (
                    <ActivityIndicator size="small" color={themeColors.amberAccentText} />
                  ) : (
                    <>
                      <Ionicons name="add-circle-outline" size={15} color={themeColors.amberAccentText} />
                      <Text style={styles.importBtnText}>补片</Text>
                    </>
                  )}
                </Pressable>
              ) : null}
              <Pressable accessibilityLabel="关闭暗房" onPress={handleClose} style={styles.closeBtn}>
                <Ionicons name="close" size={20} color={themeColors.ink} />
              </Pressable>
            </View>
          </View>

          {!paired ? (
            <View style={styles.emptyBox}>
              <Ionicons name="film-outline" size={34} color={themeColors.amber} />
              <Text style={styles.emptyTitle}>绑定伴侣后解锁共同胶片暗房</Text>
              <Text style={styles.emptyBody}>
                你们发布的状态卡片照片与收藏的聊天影像，会自动沉淀成一卷卷 35mm 底片。
              </Text>
            </View>
          ) : rolls.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="film-outline" size={34} color={themeColors.amber} />
              <Text style={styles.emptyTitle}>胶片盒里还没有底片</Text>
              <Text style={styles.emptyBody}>
                发布带照片的状态卡片、在聊天里收藏图片，或点右上角「补片」从相册导入第一张影像。
              </Text>
            </View>
          ) : (
            <>
              {/* Film Roll Tabs */}
              <View style={styles.rollTabs}>
                {rolls.map((roll, idx) => {
                  const selected = idx === activeRollIndex;
                  return (
                    <Pressable
                      key={roll.id}
                      onPress={() => {
                        setActiveRollIndex(idx);
                        setSelectedFrameId(roll.frames[0]?.id ?? null);
                        resetFrameLight();
                      }}
                      style={[styles.rollPill, selected && styles.rollPillActive]}
                    >
                      <Ionicons
                        name="film"
                        size={13}
                        color={selected ? themeColors.amberOn : themeColors.amberAccentText}
                      />
                      <Text style={[styles.rollPillText, selected && styles.rollPillTextActive]}>
                        {roll.title} ({roll.frames.length})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Warm Lamp Light-Box Inspection Stage */}
              {selectedFrame ? (
                <View style={styles.lightStage}>
                  <Animated.View style={[styles.warmLampBeam, lightHaloStyle]}>
                    <LinearGradient
                      colors={['rgba(244, 184, 106, 0.55)', 'rgba(244, 184, 106, 0)']}
                      style={StyleSheet.absoluteFill}
                    />
                  </Animated.View>
                  <View style={styles.lampHintRow}>
                    <Ionicons name="sunny-outline" size={14} color={themeColors.amberAccentText} />
                    <Text style={styles.lampHintText}>
                      {isHeldToLight
                        ? '暖灯显影中 · 已还原正片色彩'
                        : '向上拖起底片举向暖灯，查看负片转正片'}
                    </Text>
                  </View>

                  <GestureDetector gesture={liftGesture}>
                    <Animated.View style={[styles.filmFrameCard, liftedFrameStyle]}>
                      <View style={styles.sprocketRow}>
                        {SPROCKETS.map((s) => (
                          <View key={`top-${s}`} style={styles.sprocketHole} />
                        ))}
                      </View>
                      <View style={styles.frameViewport}>
                        {/* Negative layer */}
                        <Animated.View style={[StyleSheet.absoluteFill, negativeLayerStyle]}>
                          <Image
                            source={{ uri: selectedFrame.negative_url || selectedFrame.photo_url }}
                            style={styles.frameImage}
                            resizeMode="cover"
                          />
                          {!selectedFrame.negative_url ? (
                            <View style={styles.fallbackNegativeMask} />
                          ) : null}
                        </Animated.View>

                        {/* Positive layer revealed under warm light */}
                        <Animated.View style={[StyleSheet.absoluteFill, positiveLayerStyle]}>
                          <Image
                            source={{ uri: selectedFrame.photo_url }}
                            style={styles.frameImage}
                            resizeMode="cover"
                          />
                        </Animated.View>

                        {/* Darkroom red safelight developing overlay */}
                        <Animated.View
                          pointerEvents="none"
                          style={[styles.safelightOverlay, darkroomGlowStyle]}
                        />
                      </View>
                      <View style={styles.sprocketRow}>
                        {SPROCKETS.map((s) => (
                          <View key={`bot-${s}`} style={styles.sprocketHole} />
                        ))}
                      </View>
                    </Animated.View>
                  </GestureDetector>

                  <Text numberOfLines={1} style={styles.frameMeta}>
                    {selectedFrame.captured_date} · {selectedFrame.owner_name}
                    {selectedFrame.caption ? ` · 「${selectedFrame.caption}」` : ''}
                  </Text>
                </View>
              ) : null}

              {/* Horizontal Pull-Out Film Strip */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filmStrip}
              >
                {activeFrames.map((frame, idx) => {
                  const isSelected = frame.id === selectedFrame?.id;
                  return (
                    <Pressable
                      key={frame.id}
                      onPress={() => {
                        setSelectedFrameId(frame.id);
                        resetFrameLight();
                      }}
                      style={[styles.stripCell, isSelected && styles.stripCellActive]}
                    >
                      <Text style={styles.frameNumber}>{String(idx + 1).padStart(2, '0')}A</Text>
                      <Image
                        source={{ uri: frame.negative_url || frame.photo_url }}
                        style={styles.stripThumb}
                        resizeMode="cover"
                      />
                      {frame.printed ? (
                        <View style={styles.printedBadge}>
                          <Text style={styles.printedBadgeText}>已挂墙</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </ScrollView>

              {statusMessage ? <Text style={styles.statusToast}>{statusMessage}</Text> : null}

              {/* Action Row */}
              <View style={styles.actionRow}>
                <Pressable
                  accessibilityRole="button"
                  onPress={toggleHoldToLight}
                  style={styles.secondaryBtn}
                >
                  <Ionicons name="flashlight-outline" size={16} color={themeColors.amberAccentText} />
                  <Text style={styles.secondaryBtnText}>
                    {isHeldToLight ? '放回底片' : '举到暖灯下'}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={!selectedFrame || developing}
                  onPress={handleDevelop}
                  style={[styles.primaryBtn, (!selectedFrame || developing) && styles.disabledBtn]}
                >
                  {developing ? (
                    <ActivityIndicator size="small" color={themeColors.amberOn} />
                  ) : (
                    <>
                      <Ionicons name="sparkles-outline" size={16} color={themeColors.amberOn} />
                      <Text style={styles.primaryBtnText}>暗房冲印上墙</Text>
                    </>
                  )}
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function createStyles(themeColors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: isDark ? 'rgba(10, 8, 7, 0.84)' : 'rgba(42, 32, 22, 0.40)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: themeColors.glassSurfaceStrong,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: themeColors.warmBorder,
    padding: spacing.x4,
    paddingBottom: spacing.x6,
    gap: spacing.x3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 20,
    fontWeight: '700',
  },
  subtitle: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.x2,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(221, 161, 94, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.35)',
  },
  importBtnText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: themeColors.glassSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rollTabs: {
    flexDirection: 'row',
    gap: spacing.x2,
    flexWrap: 'wrap',
  },
  rollPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: themeColors.warmBorder,
  },
  rollPillActive: {
    backgroundColor: themeColors.amber,
    borderColor: themeColors.amberAccentText,
  },
  rollPillText: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  rollPillTextActive: {
    color: themeColors.amberOn,
  },
  lightStage: {
    alignItems: 'center',
    paddingTop: spacing.x2,
    paddingBottom: spacing.x1,
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 20,
    backgroundColor: '#14110F',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.22)',
  },
  warmLampBeam: {
    position: 'absolute',
    top: -16,
    width: 240,
    height: 150,
    borderRadius: 120,
    overflow: 'hidden',
  },
  lampHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.x2,
  },
  lampHintText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  filmFrameCard: {
    width: 236,
    backgroundColor: '#0E0C0B',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#3A2C22',
    gap: 6,
  },
  sprocketRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  sprocketHole: {
    width: 14,
    height: 8,
    borderRadius: 2,
    backgroundColor: '#251E19',
  },
  frameViewport: {
    width: '100%',
    height: 148,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: '#1E1510',
  },
  frameImage: {
    width: '100%',
    height: '100%',
  },
  fallbackNegativeMask: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(198, 96, 36, 0.58)',
  },
  safelightOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(176, 36, 24, 0.72)',
  },
  frameMeta: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: spacing.x2,
    marginBottom: spacing.x1,
    paddingHorizontal: spacing.x3,
  },
  filmStrip: {
    gap: 8,
    paddingVertical: 4,
  },
  stripCell: {
    width: 78,
    backgroundColor: '#100D0B',
    borderRadius: 8,
    padding: 5,
    borderWidth: 1.5,
    borderColor: '#2F251E',
    gap: 4,
  },
  stripCellActive: {
    borderColor: themeColors.amberAccentText,
  },
  frameNumber: {
    color: '#D59858',
    fontFamily: fonts.body,
    fontSize: 10,
    fontWeight: '700',
  },
  stripThumb: {
    width: '100%',
    height: 52,
    borderRadius: 3,
    backgroundColor: '#241B14',
  },
  printedBadge: {
    position: 'absolute',
    right: 4,
    top: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    backgroundColor: 'rgba(221, 161, 94, 0.9)',
  },
  printedBadgeText: {
    color: themeColors.amberOn,
    fontSize: 8,
    fontWeight: '700',
  },
  statusToast: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 12,
    textAlign: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.x3,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.45)',
    backgroundColor: 'rgba(221, 161, 94, 0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  secondaryBtnText: {
    color: themeColors.amberAccentText,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '600',
  },
  primaryBtn: {
    flex: 1.2,
    minHeight: 44,
    borderRadius: 16,
    backgroundColor: themeColors.amber,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryBtnText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: spacing.x6,
    paddingHorizontal: spacing.x4,
    gap: spacing.x2,
  },
  emptyTitle: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 16,
    fontWeight: '700',
  },
  emptyBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
  },
});
}
