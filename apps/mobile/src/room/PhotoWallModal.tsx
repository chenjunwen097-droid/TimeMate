import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { DarkroomPrint } from '@/api/room';
import { assignSharedValue } from '@/components/keyboardSync';
import { fonts, spacing, ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';

interface PhotoWallModalProps {
  visible: boolean;
  prints: DarkroomPrint[];
  initialPrintId?: string | null;
  onClose: () => void;
  onOpenDarkroom: () => void;
  onDeletePrint: (printId: string) => Promise<void>;
}

export function PhotoWallModal({
  visible,
  prints,
  initialPrintId,
  onClose,
  onOpenDarkroom,
  onDeletePrint,
}: PhotoWallModalProps) {
  const { colors: themeColors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [removing, setRemoving] = useState(false);
  const flipProgress = useSharedValue(0);

  const effectiveSelectedId = selectedId ?? initialPrintId ?? null;
  const activePrint =
    prints.find((item) => item.id === effectiveSelectedId) ?? prints[0] ?? null;

  const handleClose = () => {
    setSelectedId(null);
    setFlipped(false);
    assignSharedValue(flipProgress, 0);
    onClose();
  };

  const handleSelectPrint = (id: string) => {
    setSelectedId(id);
    setFlipped(false);
    assignSharedValue(flipProgress, withTiming(0, { duration: 240 }));
  };

  const handleToggleFlip = () => {
    const next = !flipped;
    setFlipped(next);
    assignSharedValue(
      flipProgress,
      withTiming(next ? 1 : 0, {
        duration: 460,
        easing: Easing.inOut(Easing.cubic),
      }),
    );
  };

  const handleRemove = async () => {
    if (!activePrint || removing) return;
    setRemoving(true);
    try {
      await onDeletePrint(activePrint.id);
    } finally {
      setRemoving(false);
    }
  };

  const frontStyle = useAnimatedStyle(() => ({
    opacity: flipProgress.value < 0.5 ? 1 : 0,
    transform: [
      { perspective: 1000 },
      { rotateY: `${interpolate(flipProgress.value, [0, 1], [0, 180])}deg` },
    ],
  }));

  const backStyle = useAnimatedStyle(() => ({
    opacity: flipProgress.value >= 0.5 ? 1 : 0,
    transform: [
      { perspective: 1000 },
      { rotateY: `${interpolate(flipProgress.value, [0, 1], [180, 360])}deg` },
    ],
  }));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>暗房晾片照片墙</Text>
              <Text style={styles.subtitle}>点击拍立得翻转查看背面日期与故事</Text>
            </View>
            <Pressable accessibilityLabel="关闭照片墙" onPress={handleClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={themeColors.ink} />
            </Pressable>
          </View>

          {!activePrint ? (
            <View style={styles.empty}>
              <Ionicons name="images-outline" size={34} color={themeColors.amber} />
              <Text style={styles.emptyTitle}>晾片绳还是空的</Text>
              <Text style={styles.emptyBody}>
                去书桌上的「胶片暗盒」拉出一卷底片，举到暖灯下显影并冲印挂上墙吧。
              </Text>
              <Pressable
                onPress={() => {
                  onClose();
                  onOpenDarkroom();
                }}
                style={styles.goDarkroomBtn}
              >
                <Text style={styles.goDarkroomText}>去暗房冲印第一张</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="翻转照片查看背面"
                onPress={handleToggleFlip}
                style={styles.polaroidStage}
              >
                {/* Wooden clip */}
                <View style={styles.woodenClip} />

                {/* Front face */}
                <Animated.View style={[styles.polaroidFace, frontStyle]}>
                  <View style={styles.photoBox}>
                    <Image
                      source={{ uri: activePrint.photo_url }}
                      style={styles.photo}
                      resizeMode="cover"
                    />
                  </View>
                  <View style={styles.polaroidFooter}>
                    <Text style={styles.polaroidDate}>{activePrint.captured_date}</Text>
                    <Text style={styles.flipHint}>轻点翻面 ↻</Text>
                  </View>
                </Animated.View>

                {/* Back paper face */}
                <Animated.View style={[styles.polaroidFace, styles.polaroidBack, backStyle]}>
                  <Text style={styles.backStamp}>{activePrint.captured_date}</Text>
                  <Text style={styles.backCaption}>
                    {activePrint.caption || '那一刻的光影，被安静地留在房间里。'}
                  </Text>
                  <Text style={styles.backSign}>— TimeMate Darkroom</Text>
                </Animated.View>
              </Pressable>

              {prints.length > 1 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.thumbRow}
                >
                  {prints.map((item) => {
                    const selected = item.id === activePrint.id;
                    return (
                      <Pressable
                        key={item.id}
                        onPress={() => handleSelectPrint(item.id)}
                        style={[styles.thumbWrap, selected && styles.thumbWrapActive]}
                      >
                        <Image
                          source={{ uri: item.photo_url }}
                          style={styles.thumbImg}
                          resizeMode="cover"
                        />
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}

              <View style={styles.footerRow}>
                <Pressable
                  onPress={handleRemove}
                  disabled={removing}
                  style={styles.removeBtn}
                >
                  <Ionicons name="trash-outline" size={15} color="#E69B8C" />
                  <Text style={styles.removeBtnText}>
                    {removing ? '取下中…' : '从墙上取下（不删原回忆）'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenDarkroom();
                  }}
                  style={styles.addMoreBtn}
                >
                  <Ionicons name="film-outline" size={15} color={themeColors.amberOn} />
                  <Text style={styles.addMoreText}>继续冲印</Text>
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
    justifyContent: 'center',
    padding: spacing.x4,
  },
  card: {
    backgroundColor: themeColors.glassSurfaceStrong,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: themeColors.warmBorder,
    padding: spacing.x4,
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
    fontSize: 19,
    fontWeight: '700',
  },
  subtitle: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: themeColors.glassSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  polaroidStage: {
    alignSelf: 'center',
    width: 264,
    height: 312,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.x2,
  },
  woodenClip: {
    position: 'absolute',
    top: -12,
    zIndex: 10,
    width: 22,
    height: 34,
    borderRadius: 4,
    backgroundColor: '#B88454',
    borderWidth: 1,
    borderColor: '#7A512E',
  },
  polaroidFace: {
    position: 'absolute',
    width: 252,
    height: 296,
    borderRadius: 6,
    backgroundColor: '#F3EBDF',
    padding: 12,
    paddingBottom: 16,
    justifyContent: 'space-between',
    backfaceVisibility: 'hidden',
  },
  polaroidBack: {
    backgroundColor: '#EFE4D2',
    padding: 20,
    justifyContent: 'space-between',
  },
  photoBox: {
    width: '100%',
    height: 226,
    borderRadius: 3,
    overflow: 'hidden',
    backgroundColor: '#2A221C',
  },
  photo: {
    width: '100%',
    height: '100%',
  },
  polaroidFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
  },
  polaroidDate: {
    color: '#5C4B3B',
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  flipHint: {
    color: '#9A826B',
    fontFamily: fonts.body,
    fontSize: 11,
  },
  backStamp: {
    color: '#8C6B4F',
    fontFamily: fonts.body,
    fontSize: 12,
    letterSpacing: 1.2,
  },
  backCaption: {
    color: '#34281E',
    fontFamily: 'DiaryPen',
    fontSize: 20,
    lineHeight: 30,
  },
  backSign: {
    color: '#9C826A',
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'right',
  },
  thumbRow: {
    gap: 8,
    paddingVertical: 4,
  },
  thumbWrap: {
    width: 52,
    height: 58,
    borderRadius: 6,
    padding: 3,
    backgroundColor: '#F3EBDF',
    opacity: 0.65,
  },
  thumbWrapActive: {
    opacity: 1,
    borderWidth: 2,
    borderColor: themeColors.amberAccentText,
  },
  thumbImg: {
    width: '100%',
    height: '100%',
    borderRadius: 3,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  removeBtnText: {
    color: '#E69B8C',
    fontFamily: fonts.body,
    fontSize: 12,
  },
  addMoreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeColors.amber,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
  },
  addMoreText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  empty: {
    alignItems: 'center',
    paddingVertical: spacing.x5,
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
  goDarkroomBtn: {
    marginTop: spacing.x2,
    backgroundColor: themeColors.amber,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 16,
  },
  goDarkroomText: {
    color: themeColors.amberOn,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
});
}
