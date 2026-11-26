import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  connectRoomLiveSocket,
  createDarkroomPrint,
  createDarkroomUpload,
  deleteDarkroomPrint,
  getRoomState,
  tapRoomLamp,
  updateRoomAtmosphere,
  updateRoomPreferences,
  type DarkroomPrint,
  type FilmFrame,
  type ResolvedRoomScene,
  type RoomAtmosphere,
  type RoomState,
} from '@/api/room';
import { useAuth } from '@/auth/AuthContext';
import { assignSharedValue } from '@/components/keyboardSync';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';
import { colors, fonts, spacing } from '@/theme';
import { AtmosphereSheet } from './AtmosphereSheet';
import { FilmDarkroomModal } from './FilmDarkroomModal';
import { PhotoWallModal } from './PhotoWallModal';
import { RoomAtmosphereEffects } from './RoomAtmosphereEffects';
import {
  CLOTHESLINE_SLOTS,
  resolveRoomScene,
  ROOM_ASPECT_RATIO,
  ROOM_BACKDROPS,
  ROOM_HOTSPOTS,
  ROOM_SCENE_META,
  type RoomHotspotConfig,
} from './roomConfig';

function formatRelativeGlow(isoTimestamp: string | null): string | null {
  if (!isoTimestamp) return null;
  const parsed = Date.parse(isoTimestamp);
  if (Number.isNaN(parsed)) return null;
  const diffMin = Math.max(0, Math.floor((Date.now() - parsed) / 60000));
  if (diffMin < 1) return '刚刚';
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} 小时前`;
  return null;
}

export function ImmersiveRoomScreen() {
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const { status: authStatus, accessToken, request, user } = useAuth();

  const [roomState, setRoomState] = useState<RoomState>({
    paired: false,
    couple_id: null,
    atmosphere: 'auto',
    copresence_enabled: true,
    partner_in_room: false,
    lamp_lit_by_user_id: null,
    lamp_lit_by_nickname: null,
    lamp_lit_at: null,
    prints: [],
    film_rolls: [],
  });
  const [appActive, setAppActive] = useState(true);
  const [lampPulseKey, setLampPulseKey] = useState(0);
  const [toastText, setToastText] = useState<string | null>(null);
  const [atmosphereOpen, setAtmosphereOpen] = useState(false);
  const [darkroomOpen, setDarkroomOpen] = useState(false);
  const [photoWallOpen, setPhotoWallOpen] = useState(false);
  const [selectedPrintId, setSelectedPrintId] = useState<string | null>(null);

  // Canvas sized to fill screen height while keeping exact 1920x1072 aspect ratio
  const canvasHeight = Math.max(screenH, 640);
  const canvasWidth = Math.max(Math.round(canvasHeight * ROOM_ASPECT_RATIO), Math.round(screenW * 1.42));
  const maxPan = Math.max(0, canvasWidth - screenW);
  const initialPan = -maxPan * 0.5;

  const panX = useSharedValue(initialPan);
  const panStartX = useSharedValue(initialPan);

  useEffect(() => {
    assignSharedValue(panX, -maxPan * 0.5);
    assignSharedValue(panStartX, -maxPan * 0.5);
  }, [maxPan, panStartX, panX]);

  // Smooth crossfade between scenes: keep only 1 backdrop mounted at rest (zero extra power)
  const displayedScene = useMemo(
    () => resolveRoomScene(roomState.atmosphere),
    [roomState.atmosphere],
  );
  const [previousScene, setPreviousScene] = useState<ResolvedRoomScene | null>(null);
  const crossfadeOpacity = useSharedValue(1);
  const crossfadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerSceneCrossfade = useCallback(
    (fromScene: ResolvedRoomScene, toScene: ResolvedRoomScene) => {
      if (fromScene === toScene) return;
      setPreviousScene(fromScene);
      assignSharedValue(crossfadeOpacity, 0);
      assignSharedValue(
        crossfadeOpacity,
        withTiming(1, {
          duration: 620,
          easing: Easing.inOut(Easing.quad),
        }),
      );
      if (crossfadeTimerRef.current) clearTimeout(crossfadeTimerRef.current);
      crossfadeTimerRef.current = setTimeout(() => setPreviousScene(null), 660);
    },
    [crossfadeOpacity],
  );

  useEffect(
    () => () => {
      if (crossfadeTimerRef.current) clearTimeout(crossfadeTimerRef.current);
    },
    [],
  );

  const showToast = useCallback((message: string) => {
    setToastText(message);
  }, []);

  useEffect(() => {
    if (!toastText) return;
    const timer = setTimeout(() => setToastText(null), 2600);
    return () => clearTimeout(timer);
  }, [toastText]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (authStatus !== 'authenticated') return;
    let cancelled = false;
    void getRoomState(request)
      .then((next) => {
        if (!cancelled) {
          setRoomState(next);
        }
      })
      .catch(() => {
        // Keep solo local scene usable offline
      });
    return () => {
      cancelled = true;
    };
  }, [authStatus, request]);

  const currentUserIdRef = useRef(user?.id);
  useEffect(() => {
    currentUserIdRef.current = user?.id;
  }, [user?.id]);

  useEffect(() => {
    if (!roomState.paired || !roomState.couple_id || !accessToken) {
      return undefined;
    }
    return connectRoomLiveSocket(roomState.couple_id, accessToken, (event) => {
      if (event.type === 'room.copresence') {
        setRoomState((prev) => ({
          ...prev,
          partner_in_room: prev.copresence_enabled ? event.data.partner_in_room : false,
        }));
      } else if (event.type === 'room.atmosphere_updated') {
        setRoomState((prev) => {
          const from = resolveRoomScene(prev.atmosphere);
          const to = resolveRoomScene(event.data.atmosphere);
          triggerSceneCrossfade(from, to);
          return {
            ...prev,
            atmosphere: event.data.atmosphere,
          };
        });
      } else if (event.type === 'room.lamp_resonance') {
        setLampPulseKey((k) => k + 1);
        setRoomState((prev) => ({
          ...prev,
          lamp_lit_by_user_id: event.data.lamp_lit_by_user_id,
          lamp_lit_by_nickname: event.data.lamp_lit_by_nickname,
          lamp_lit_at: event.data.lamp_lit_at,
        }));
        if (event.data.lamp_lit_by_user_id !== currentUserIdRef.current) {
          showToast(`${event.data.lamp_lit_by_nickname} 轻触了暖灯，替你留了一束光`);
        }
      } else if (event.type === 'room.print_added') {
        setRoomState((prev) => ({
          ...prev,
          prints: [event.data, ...prev.prints.filter((p) => p.id !== event.data.id)],
        }));
      } else if (event.type === 'room.print_removed') {
        setRoomState((prev) => ({
          ...prev,
          prints: prev.prints.filter((p) => p.id !== event.data.id),
        }));
      }
    });
  }, [accessToken, roomState.couple_id, roomState.paired, showToast, triggerSceneCrossfade]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .onStart(() => {
          assignSharedValue(panStartX, panX.value);
        })
        .onUpdate((e) => {
          const raw = panStartX.value + e.translationX;
          assignSharedValue(panX, Math.max(-maxPan, Math.min(0, raw)));
        })
        .onEnd((e) => {
          const projected = panX.value + e.velocityX * 0.14;
          const clamped = Math.max(-maxPan, Math.min(0, projected));
          assignSharedValue(panX, withSpring(clamped, { damping: 24, stiffness: 160 }));
        }),
    [maxPan, panStartX, panX],
  );

  const focusCanvas = useCallback(
    (ratio: number) => {
      const target = -maxPan * Math.max(0, Math.min(1, ratio));
      assignSharedValue(
        panX,
        withTiming(target, {
          duration: 420,
          easing: Easing.out(Easing.cubic),
        }),
      );
    },
    [maxPan, panX],
  );

  const handleLampTap = useCallback(async () => {
    setLampPulseKey((k) => k + 1);
    if (!roomState.paired) {
      showToast('暖灯轻轻亮起，陪你度过这一刻');
      return;
    }
    try {
      const result = await tapRoomLamp(request);
      setRoomState((prev) => ({
        ...prev,
        lamp_lit_by_user_id: result.lamp_lit_by_user_id,
        lamp_lit_by_nickname: result.lamp_lit_by_nickname,
        lamp_lit_at: result.lamp_lit_at,
        partner_in_room: result.partner_in_room,
      }));
      showToast(
        result.partner_in_room
          ? '暖灯共鸣已送达正在房间里的 TA'
          : '已替 TA 留下一盏暖灯，下次进房就能看到余温',
      );
    } catch {
      showToast('暖灯轻轻亮起');
    }
  }, [request, roomState.paired, showToast]);

  const handleHotspotPress = useCallback(
    (hotspot: RoomHotspotConfig) => {
      focusCanvas(hotspot.focusRatio);
      switch (hotspot.id) {
        case 'photo_wall':
          setSelectedPrintId(null);
          setPhotoWallOpen(true);
          break;
        case 'window_atmosphere':
          setAtmosphereOpen(true);
          break;
        case 'warm_lamp':
          void handleLampTap();
          break;
        case 'film_canister':
          setDarkroomOpen(true);
          break;
        case 'diary_notebook':
          router.push('/emotion/diary');
          break;
        case 'mamai_shelf':
          router.push('/mamai');
          break;
      }
    },
    [focusCanvas, handleLampTap],
  );

  const handleSelectAtmosphere = useCallback(
    async (next: RoomAtmosphere) => {
      const toScene = resolveRoomScene(next);
      triggerSceneCrossfade(displayedScene, toScene);
      setRoomState((prev) => ({ ...prev, atmosphere: next }));
      setAtmosphereOpen(false);
      if (roomState.paired && authStatus === 'authenticated') {
        try {
          const updated = await updateRoomAtmosphere(request, next);
          setRoomState(updated);
        } catch {
          // Keep optimistic local switch
        }
      }
    },
    [authStatus, displayedScene, request, roomState.paired, triggerSceneCrossfade],
  );

  const handleToggleCopresence = useCallback(
    async (enabled: boolean) => {
      setRoomState((prev) => ({
        ...prev,
        copresence_enabled: enabled,
        partner_in_room: enabled ? prev.partner_in_room : false,
      }));
      if (authStatus === 'authenticated') {
        try {
          await updateRoomPreferences(request, enabled);
        } catch {
          // Keep optimistic preference
        }
      }
    },
    [authStatus, request],
  );

  const handleDevelopPrint = useCallback(
    async (frame: FilmFrame) => {
      const created = await createDarkroomPrint(request, {
        source_type: frame.source_type,
        source_id: frame.source_id,
        photo_object_key: frame.photo_object_key,
        caption: frame.caption,
        mood_key: frame.mood_key,
        captured_date: frame.captured_date,
      });
      setRoomState((prev) => ({
        ...prev,
        prints: [created, ...prev.prints.filter((item) => item.id !== created.id)],
      }));
    },
    [request],
  );

  const handleImportManualPhoto = useCallback(
    async (asset: {
      uri: string;
      mimeType: string;
      fileName: string;
      fileSize: number;
    }) => {
      const uploaded = await uploadLocalMedia(request, {
        kind: 'image',
        uri: asset.uri,
        contentType: asset.mimeType,
        fileName: asset.fileName,
        sizeBytes: asset.fileSize,
        createUploadTarget: (req, params) =>
          createDarkroomUpload(req, {
            content_type: params.content_type,
            size_bytes: params.size_bytes,
            file_name: params.file_name,
          }),
      });
      const created = await createDarkroomPrint(request, {
        source_type: 'manual_upload',
        photo_object_key: uploaded.object_key,
        caption: '从胶片暗房珍藏的一刻',
      });
      setRoomState((prev) => ({
        ...prev,
        prints: [created, ...prev.prints.filter((item) => item.id !== created.id)],
      }));
    },
    [request],
  );

  const handleDeletePrint = useCallback(
    async (printId: string) => {
      await deleteDarkroomPrint(request, printId);
      setRoomState((prev) => ({
        ...prev,
        prints: prev.prints.filter((item) => item.id !== printId),
      }));
    },
    [request],
  );

  const canvasStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: panX.value }],
  }));

  const currentLayerStyle = useAnimatedStyle(() => ({
    opacity: crossfadeOpacity.value,
  }));

  const sceneMeta = ROOM_SCENE_META[displayedScene];
  const partnerLampGlow = useMemo(() => {
    if (!roomState.lamp_lit_by_user_id || roomState.lamp_lit_by_user_id === user?.id) {
      return null;
    }
    const rel = formatRelativeGlow(roomState.lamp_lit_at);
    return rel ? `${roomState.lamp_lit_by_nickname ?? 'TA'} ${rel}点亮了暖灯` : null;
  }, [
    roomState.lamp_lit_at,
    roomState.lamp_lit_by_nickname,
    roomState.lamp_lit_by_user_id,
    user?.id,
  ]);

  const wallPrints: DarkroomPrint[] = roomState.prints.slice(0, CLOTHESLINE_SLOTS.length);

  return (
    <View style={styles.root}>
      <GestureDetector gesture={panGesture}>
        <Animated.View
          style={[
            styles.canvas,
            { width: canvasWidth, height: canvasHeight },
            canvasStyle,
          ]}
        >
          {/* Outgoing backdrop only mounted during 620ms crossfade */}
          {previousScene ? (
            <Image
              source={ROOM_BACKDROPS[previousScene]}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          ) : null}

          {/* Active backdrop */}
          <Animated.Image
            source={ROOM_BACKDROPS[displayedScene]}
            style={[StyleSheet.absoluteFill, currentLayerStyle]}
            resizeMode="cover"
          />

          {/* 60fps UI-thread dynamic lighting, clouds, rain, dust, lamp halo & ripples */}
          <RoomAtmosphereEffects
            scene={displayedScene}
            canvasWidth={canvasWidth}
            canvasHeight={canvasHeight}
            active={appActive}
            partnerInRoom={roomState.partner_in_room}
            lampPulseKey={lampPulseKey}
          />

          {/* Hanging developed polaroid prints clipped to the left wall clothesline */}
          {wallPrints.map((print, idx) => {
            const slot = CLOTHESLINE_SLOTS[print.wall_slot_index % CLOTHESLINE_SLOTS.length]
              ?? CLOTHESLINE_SLOTS[idx % CLOTHESLINE_SLOTS.length];
            return (
              <Pressable
                key={print.id}
                accessibilityRole="button"
                accessibilityLabel={`查看晾片墙照片 ${print.captured_date}`}
                onPress={() => {
                  setSelectedPrintId(print.id);
                  setPhotoWallOpen(true);
                }}
                style={[
                  styles.hangingPrint,
                  {
                    left: slot.x * canvasWidth - 22,
                    top: slot.y * canvasHeight + 4,
                    transform: [{ rotate: `${slot.tiltDeg}deg` }],
                  },
                ]}
              >
                <Image
                  source={{ uri: print.photo_url }}
                  style={styles.hangingPrintImg}
                  resizeMode="cover"
                />
              </Pressable>
            );
          })}

          {/* Interactive object hotspots */}
          {ROOM_HOTSPOTS.map((hotspot) => (
            <Pressable
              key={hotspot.id}
              accessibilityRole="button"
              accessibilityLabel={`${hotspot.label}，${hotspot.hint}`}
              onPress={() => handleHotspotPress(hotspot)}
              style={[
                styles.hotspot,
                {
                  left: hotspot.x * canvasWidth,
                  top: hotspot.y * canvasHeight,
                  width: hotspot.width * canvasWidth,
                  height: hotspot.height * canvasHeight,
                },
              ]}
            >
              <View style={styles.hotspotBeacon} />
            </Pressable>
          ))}
        </Animated.View>
      </GestureDetector>

      {/* Top Minimal Floating HUD */}
      <View
        pointerEvents="box-none"
        style={[styles.topHud, { paddingTop: Math.max(insets.top, 12) + 6 }]}
      >
        <Pressable
          accessibilityLabel="返回首页"
          onPress={() => router.back()}
          style={styles.hudPill}
        >
          <Ionicons name="chevron-back" size={18} color={colors.ink} />
          <Text style={styles.hudPillText}>离开房间</Text>
        </Pressable>

        <View style={styles.topRightHud}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setAtmosphereOpen(true)}
            style={styles.hudPill}
          >
            <View
              style={[
                styles.statusDot,
                roomState.partner_in_room && styles.statusDotActive,
              ]}
            />
            <Text style={styles.hudPillText}>
              {roomState.partner_in_room ? 'TA 也在这间房里' : sceneMeta.label}
            </Text>
          </Pressable>

          <Pressable
            accessibilityLabel="去聊天"
            onPress={() => router.push('/conversation')}
            style={styles.hudIconBtn}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.amberBright} />
          </Pressable>
        </View>
      </View>

      {/* Optional Lingering Lamp Glow Banner */}
      {toastText || partnerLampGlow ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          <View style={styles.toastPill}>
            <Ionicons name="sparkles" size={13} color={colors.amberBright} />
            <Text style={styles.toastLabel}>{toastText || partnerLampGlow}</Text>
          </View>
        </View>
      ) : null}

      {/* Bottom Lightweight Spatial Object Dock */}
      <View
        pointerEvents="box-none"
        style={[styles.bottomDock, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dockScroll}
        >
          {ROOM_HOTSPOTS.map((hotspot) => (
            <Pressable
              key={`dock-${hotspot.id}`}
              accessibilityRole="button"
              onPress={() => handleHotspotPress(hotspot)}
              style={styles.dockChip}
            >
              <Text style={styles.dockChipText}>{hotspot.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      <AtmosphereSheet
        visible={atmosphereOpen}
        atmosphere={roomState.atmosphere}
        copresenceEnabled={roomState.copresence_enabled}
        paired={roomState.paired}
        onSelectAtmosphere={handleSelectAtmosphere}
        onToggleCopresence={handleToggleCopresence}
        onClose={() => setAtmosphereOpen(false)}
      />

      <FilmDarkroomModal
        visible={darkroomOpen}
        paired={roomState.paired}
        rolls={roomState.film_rolls}
        onClose={() => setDarkroomOpen(false)}
        onDevelopPrint={handleDevelopPrint}
        onImportManualPhoto={handleImportManualPhoto}
      />

      <PhotoWallModal
        visible={photoWallOpen}
        prints={roomState.prints}
        initialPrintId={selectedPrintId}
        onClose={() => setPhotoWallOpen(false)}
        onOpenDarkroom={() => setDarkroomOpen(true)}
        onDeletePrint={handleDeletePrint}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#120F0D',
    overflow: 'hidden',
  },
  canvas: {
    position: 'relative',
  },
  hangingPrint: {
    position: 'absolute',
    width: 44,
    height: 54,
    backgroundColor: '#F2E9DC',
    padding: 3,
    paddingBottom: 9,
    borderRadius: 2,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  hangingPrintImg: {
    width: '100%',
    height: '100%',
    borderRadius: 1,
  },
  hotspot: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hotspotBeacon: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 224, 174, 0.55)',
    borderWidth: 2,
    borderColor: 'rgba(255, 240, 210, 0.85)',
  },
  topHud: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: spacing.x4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topRightHud: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(20, 16, 13, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.28)',
  },
  hudPillText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  hudIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(20, 16, 13, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.28)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.amber,
  },
  statusDotActive: {
    backgroundColor: '#8BE2B0',
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 104,
    alignItems: 'center',
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(22, 18, 15, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.4)',
  },
  toastLabel: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  bottomDock: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  dockScroll: {
    paddingHorizontal: spacing.x4,
    gap: 8,
  },
  dockChip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(20, 16, 13, 0.76)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.30)',
  },
  dockChipText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
});
