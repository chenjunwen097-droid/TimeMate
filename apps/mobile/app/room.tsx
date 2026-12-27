import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Heart, Scan } from 'lucide-react-native';
import {
  DarkroomPrintSheet,
  LocalDemoBanner,
  PolaroidDetailSheet,
  PrimaryButton,
  PrintPhotoImage,
  RoomAtmosphereSheet,
} from '../src/components';
import RoomScene3DDom from '../src/components/RoomScene3DDom';
import { useAuth, useRoom } from '../src/providers';
import { useThemeMode } from '../src/theme';
import { PortraitImage } from '../src/components/PortraitImage';
import type { RoomActionKind } from '../src/room/bridgeProtocol';
import { createRoomGlbPullReader } from '../src/room/loadRoomAssets';
import { ROOM_LAYERS } from '../src/room/roomLayers';
import { ROOM_OVERVIEW_COVER } from '../src/room/roomAssets';
import {
  ROOM_ATMOSPHERES,
  ROOM_STATION_ORDER,
  ROOM_STATIONS,
  type RoomStationId,
} from '../src/room/roomConfig';
import { ROOM_PHOTO_WALL_LIMIT, createRoomLifecycleController } from '../src/state/room';
import {
  RITUAL_DURATIONS_MS,
  RITUAL_LIGHT_OFF,
  type RitualLightState,
} from '../src/room/darkroomRitual';

const MAMAI_AVATAR = require('../assets/images/mamai-avatar.png');

export default function ImmersiveRoomScreen() {
  const router = useRouter();
  const dark = useThemeMode() === 'dark';
  const insets = useSafeAreaInsets();
  const { tier, requestAccess, couple } = useAuth();
  const partnerName = couple?.partnerNickname?.trim() || 'TA';
  const partnerAvatarUrl = couple?.partnerAvatarUrl ?? null;
  const {
    snapshot,
    warmPulseToken,
    enterRoom,
    leaveRoom,
    setAtmosphere,
    triggerWarmLamp,
    addDarkroomPrint,
    removeWallPrint,
    updatePrintNote,
    refreshPrintPhotoUrl,
    ensurePrintPhotoUrlFresh,
  } = useRoom();

  const [stationId, setStationId] = useState<RoomStationId>('center');
  const [sceneReady, setSceneReady] = useState(false);
  const [sceneReloadToken, setSceneReloadToken] = useState(0);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [atmoSheetOpen, setAtmoSheetOpen] = useState(false);
  const [darkroomOpen, setDarkroomOpen] = useState(false);
  // Ritual light (#25): safelight drives the countertop nightlight,
  // curtain dims the room in daytime; both restore when the flow ends.
  const [ritualLight, setRitualLight] = useState<RitualLightState>(RITUAL_LIGHT_OFF);
  const curtainOpacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(curtainOpacity, {
      toValue: ritualLight.curtainClosed ? 1 : 0,
      duration: RITUAL_DURATIONS_MS.curtain,
      useNativeDriver: true,
    }).start();
  }, [ritualLight.curtainClosed, curtainOpacity]);
  const [darkroomIntent, setDarkroomIntent] = useState<'camera' | null>(null);
  const [printListOpen, setPrintListOpen] = useState(false);
  const [activeSlotIndex, setActiveSlotIndex] = useState<number | null>(null);
  const [highlightSlotIndex, setHighlightSlotIndex] = useState<number | null>(null);
  const [toast, setToast] = useState<{ message: string; actionSlot?: number } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, actionSlot?: number) => {
    setToast({ message, actionSlot });
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), actionSlot ? 4500 : 2200);
  }, []);

  const goSeePrint = useCallback((slotIndex: number) => {
    setStationId('photowall');
    setHighlightSlotIndex(slotIndex);
    setToast(null);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightSlotIndex(null), 3500);
  }, []);

  // Pull-based model bridge: the scene requests model chunks once it
  // mounts, so host re-renders never re-serialize the model and station
  // switches never rebuild the renderer.
  const glbReaderRef = useRef<ReturnType<typeof createRoomGlbPullReader> | null>(null);
  if (!glbReaderRef.current) {
    glbReaderRef.current = createRoomGlbPullReader();
  }
  useEffect(() => {
    const reader = glbReaderRef.current;
    return () => {
      reader?.dispose();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, []);

  const handleSceneError = useCallback((msg: string) => {
    setSceneReady(false);
    setSceneError(msg);
  }, []);

  const handleSceneRetry = useCallback(() => {
    setSceneError(null);
    setSceneReloadToken((n) => n + 1);
  }, []);

  // Strict lifecycle controller: immediate pause + single leaveRoom() + idempotent dispose()
  const lifecycleRef = useRef<ReturnType<typeof createRoomLifecycleController> | null>(null);
  if (!lifecycleRef.current) {
    lifecycleRef.current = createRoomLifecycleController({
      initialAppState: AppState.currentState ?? 'active',
      onPause: () => setPaused(true),
      onResume: () => {
        setPaused(false);
        enterRoom();
      },
      onLeaveRoom: () => leaveRoom(),
      onDispose: () => {
        // RoomScene3DDom disposes WebGL resources directly inside its unmount cleanup.
      },
    });
  }

  useFocusEffect(
    useCallback(() => {
      lifecycleRef.current?.onFocus();
      return () => {
        lifecycleRef.current?.onBlur();
      };
    }, []),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      lifecycleRef.current?.onAppStateChange(nextState);
    });
    return () => {
      sub.remove();
      lifecycleRef.current?.dispose();
    };
  }, []);

  const handleOpenDarkroom = useCallback(
    (intent?: 'camera') => {
      const decision = requestAccess('room_darkroom_print', '/room');
      if (decision.outcome !== 'allow') return;
      setStationId('photowall');
      setDarkroomIntent(intent ?? null);
      setDarkroomOpen(true);
    },
    [requestAccess],
  );

  const openMamai = useCallback(() => {
    const decision = requestAccess('mamai_chat', '/mamai');
    if (decision.outcome === 'allow') {
      router.push('/mamai' as never);
    }
  }, [requestAccess, router]);

  const handleNodeAction = useCallback(
    (
      action: RoomActionKind,
      slotIndex?: number,
      nextStationId?: RoomStationId,
      darkroomIntent?: 'camera',
    ) => {
      // First tap from another station glides closer; the warm lamp answers
      // immediately wherever you stand. Tapping again on arrival triggers.
      if (nextStationId && nextStationId !== stationId) {
        setStationId(nextStationId);
        if (action !== 'warm_lamp') {
          showToast(`走近「${ROOM_STATIONS[nextStationId].label}」`);
          return;
        }
      }
      switch (action) {
        case 'warm_lamp':
          void triggerWarmLamp().then((ok) =>
            showToast(ok ? '轻触暖灯，暖意已点亮' : '暖灯没点亮，请检查网络后重试'),
          );
          break;
        case 'open_darkroom':
          handleOpenDarkroom(darkroomIntent);
          break;
        case 'flip_polaroid': {
          if (!slotIndex) break;
          const found = snapshot.prints.find((p) => p.slotIndex === slotIndex) ?? null;
          if (found) {
            ensurePrintPhotoUrlFresh(found.slotIndex);
            setActiveSlotIndex(found.slotIndex);
          } else {
            showToast('这里还空着，点「暗房冲印」挂上新照片');
          }
          break;
        }
        case 'open_mamai':
          openMamai();
          break;
        case 'cycle_atmosphere':
          setAtmoSheetOpen(true);
          break;
        case 'focus_station':
          if (nextStationId) {
            setStationId(nextStationId);
          }
          break;
        case 'exit_room':
          router.back();
          break;
      }
    },
    [
      stationId,
      triggerWarmLamp,
      handleOpenDarkroom,
      snapshot.prints,
      ensurePrintPhotoUrlFresh,
      openMamai,
      router,
      showToast,
    ],
  );

  const activePrint =
    activeSlotIndex !== null
      ? snapshot.prints.find((p) => p.slotIndex === activeSlotIndex) ?? null
      : null;

  const currentAtmo = ROOM_ATMOSPHERES[snapshot.atmosphere];
  const copresenceLabel =
    tier !== 'paired'
      ? '本地漫游预览'
      : snapshot.partnerInRoom
        ? 'TA 也在这间房里'
        : currentAtmo.label;
  const stationMeta = ROOM_STATIONS[stationId];

  return (
    <View style={styles.root}>
      {/* Loading panorama: the full room cover shown uncropped (contain)
          over a blurred fill of itself, so the portrait screen never
          crops the sofa/bed out of the frame while the GLB loads. */}
      {!sceneReady ? (
        <View pointerEvents="none" style={styles.panoramaLayer}>
          <Image
            source={ROOM_OVERVIEW_COVER}
            style={styles.panoramaFill}
            resizeMode="cover"
            blurRadius={28}
          />
          <View style={styles.panoramaShade} />
          <Image
            source={ROOM_OVERVIEW_COVER}
            style={styles.panorama}
            resizeMode="contain"
          />
        </View>
      ) : null}

      <View style={StyleSheet.absoluteFill}>
        <RoomScene3DDom
          dom={{
            matchContents: false,
            scrollEnabled: false,
            style: { flex: 1, backgroundColor: 'transparent' },
          }}
          onInitGlbRead={glbReaderRef.current.initNativeGlbRead}
          onReadGlbChunk={glbReaderRef.current.readNativeGlbChunk}
          reloadToken={sceneReloadToken}
          atmosphere={snapshot.atmosphere}
          stationId={stationId}
          paused={paused}
          warmPulseToken={warmPulseToken}
          partnerInRoom={snapshot.partnerInRoom}
          prints={snapshot.prints}
          activeSlotIndex={activeSlotIndex}
          onNodeAction={handleNodeAction}
          onPrintPhotoError={refreshPrintPhotoUrl}
          highlightSlotIndex={highlightSlotIndex}
          safetyLightOn={ritualLight.safetyLightOn}
          trayLiquidMode={ritualLight.liquidMode}
          trayLiquidAgitation={ritualLight.liquidAgitation}
          onReady={() => setSceneReady(true)}
          onError={handleSceneError}
        />
      </View>

      {/* Daytime curtain: pulled while the ritual runs, opened again
          when the photo hangs or the sheet closes. */}
      <Animated.View
        pointerEvents="none"
        style={[styles.curtainVeil, { opacity: curtainOpacity }]}
      />

      {!sceneReady && !sceneError ? (
        <View pointerEvents="none" style={styles.loadingOverlay}>
          <View style={styles.loadingPill}>
            <ActivityIndicator color="#F3D39C" />
            <Text style={styles.loadingText}>正在推开暖灯书房…</Text>
          </View>
        </View>
      ) : null}

      {sceneError ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorTitle}>3D 房间暂未加载完成</Text>
          <Text style={styles.errorDesc}>房间没加载出来，检查网络后重试</Text>
          <PrimaryButton compact label="轻触重试" onPress={handleSceneRetry} />
          <PrimaryButton compact label="返回探索" onPress={() => router.back()} />
        </View>
      ) : null}

      {/* Top HUD: leave / back to center / atmosphere & presence / shortcuts */}
      <View
        pointerEvents="box-none"
        style={[styles.topBar, { top: Math.max(insets.top, 12) + 4 }]}
      >
        <View style={styles.hudGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="离开房间"
            onPress={() => router.back()}
            style={[styles.glassPill, styles.glassPillRow]}
          >
            <ArrowLeft size={13} color="#FFF9EE" strokeWidth={2.2} />
            <Text numberOfLines={1} style={styles.pillText}>离开房间</Text>
          </Pressable>
          {stationId !== 'center' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="退回全屋环视"
              onPress={() => setStationId('center')}
              style={[styles.glassPill, styles.glassPillRow]}
            >
              <Scan size={13} color="#F3D39C" strokeWidth={2.2} />
              <Text numberOfLines={1} style={styles.pillAccent}>退回全屋环视</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.hudGroup}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="窗景与氛围"
            onPress={() => setAtmoSheetOpen(true)}
            style={[styles.glassPill, styles.glassPillRow]}
          >
            <View
              style={[
                styles.presenceDot,
                {
                  backgroundColor: snapshot.partnerInRoom
                    ? '#FFB067'
                    : 'rgba(243,211,156,0.55)',
                },
              ]}
            />
            {/* At a station the left group grows; drop the copresence
                text (dot stays) so TA/MaMai names are not truncated. */}
            {stationId === 'center' ? (
              <Text numberOfLines={1} style={styles.pillText}>{copresenceLabel}</Text>
            ) : null}
          </Pressable>
          {/* TA vs MaMai: avatar + name double coding, never a bare icon.
              No unread badge: no unread count exists to show honestly. */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="和 TA 聊天"
            onPress={() => router.push('/conversation' as never)}
            style={[styles.glassPill, styles.glassPillRow, styles.chatCapsule]}
          >
            {partnerAvatarUrl ? (
              <Image source={{ uri: partnerAvatarUrl }} style={styles.capsuleAvatar} />
            ) : (
              <View style={[styles.capsuleAvatar, styles.capsuleAvatarFallback]}>
                <Heart size={11} color="#F3D39C" strokeWidth={2.2} />
              </View>
            )}
            <Text numberOfLines={1} style={[styles.pillText, styles.capsuleName]}>
              {partnerName}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="和麦麦聊天"
            onPress={openMamai}
            style={[styles.glassPill, styles.glassPillRow, styles.chatCapsule, styles.mamaiCapsule]}
          >
            <PortraitImage amber={dark} source={MAMAI_AVATAR} style={styles.capsuleAvatar} resizeMode="contain" />
            <Text numberOfLines={1} style={[styles.pillText, styles.capsuleName]}>
              麦麦
            </Text>
          </Pressable>
        </View>
      </View>

      <LocalDemoBanner
        subject="沉浸房间"
        style={[styles.demoBanner, { top: Math.max(insets.top, 12) + 46 }]}
      />

      {/* Bottom dock: toast, station actions, gesture hint, station
          switcher. The toast is part of this column so the dock gap
          guarantees its distance from the action pills at every
          station, font scale and hint wrap. */}
      <View
        pointerEvents="box-none"
        style={[styles.bottomDock, { bottom: Math.max(insets.bottom, 12) + 8 }]}
      >
        {toast ? (
          toast.actionSlot !== undefined ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${toast.message}，去照片墙看看`}
              onPress={() => goSeePrint(toast.actionSlot as number)}
              style={styles.toast}
            >
              <Text style={styles.toastText}>{toast.message} · 去照片墙看看</Text>
            </Pressable>
          ) : (
            <View pointerEvents="none" style={styles.toast}>
              <Text style={styles.toastText}>{toast.message}</Text>
            </View>
          )
        ) : null}
        {snapshot.syncStale ? (
          <Text pointerEvents="none" style={styles.syncHint}>
            {snapshot.syncError ?? '房间同步失败，照片墙可能不是最新'}
          </Text>
        ) : null}
        {stationId === 'desk' ? (
          <View style={styles.contextActionsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void triggerWarmLamp().then((ok) =>
                  showToast(ok ? '轻触暖灯，暖意已点亮' : '暖灯没点亮，请检查网络后重试'),
                );
              }}
              style={styles.actionPill}
            >
              <Text style={styles.actionPillText}>书桌暖灯共鸣</Text>
            </Pressable>
          </View>
        ) : null}

        {stationId === 'bookshelf' ? (
          <View style={styles.contextActionsRow}>
            <Pressable accessibilityRole="button" onPress={openMamai} style={styles.actionPill}>
              <Text style={styles.actionPillText}>找麦麦聊聊</Text>
            </Pressable>
          </View>
        ) : null}

        {stationId === 'photowall' ? (
          <View style={styles.contextActionsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                // Signed URLs die after 120s; the wall texture may be
                // fine while list thumbs would mount dead URLs.
                for (const print of snapshot.prints) {
                  ensurePrintPhotoUrlFresh(print.slotIndex);
                }
                setPrintListOpen(true);
              }}
              style={styles.actionPill}
            >
              <Text style={styles.actionPillText}>
                翻看手记 {snapshot.prints.length}/{ROOM_PHOTO_WALL_LIMIT}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => handleOpenDarkroom()}
              style={styles.actionPill}
            >
              <Text style={styles.actionPillText}>暗房冲印</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.gestureHint}>{stationMeta.hint}</Text>

        <View style={styles.stationDock}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.stationScroll}
          >
            {ROOM_STATION_ORDER.map((id) => {
              const station = ROOM_STATIONS[id];
              const active = id === stationId;
              return (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  accessibilityLabel={station.label}
                  onPress={() => setStationId(id)}
                  style={[styles.stationPill, active && styles.stationPillActive]}
                >
                  <Text style={[styles.stationText, active && styles.stationTextActive]}>
                    {station.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>

      <RoomAtmosphereSheet
        visible={atmoSheetOpen}
        current={snapshot.atmosphere}
        onSelect={(next) => {
          void setAtmosphere(next).then((ok) => {
            if (!ok) showToast('氛围没切换成功，请检查网络后重试');
          });
        }}
        onClose={() => setAtmoSheetOpen(false)}
      />

      <DarkroomPrintSheet
        visible={darkroomOpen}
        prints={snapshot.prints}
        initialIntent={darkroomIntent}
        atmosphere={snapshot.atmosphere}
        onRitualLightChange={setRitualLight}
        onClose={() => {
          setDarkroomOpen(false);
          setDarkroomIntent(null);
        }}
        onSubmit={async (input) => addDarkroomPrint(input)}
        onRemoveSlot={async (slotIndex) => {
          const removed = await removeWallPrint(slotIndex);
          return removed !== null;
        }}
        onSaveNote={async (slotIndex, note) => {
          const decision = requestAccess('room_darkroom_print', '/room');
          if (decision.outcome !== 'allow') return false;
          return updatePrintNote(slotIndex, note);
        }}
        onComplete={(slotIndex, replaced) =>
          showToast(replaced ? '挂好了，原回忆未删' : '挂好了', slotIndex)
        }
      />

      <Modal
        transparent
        animationType="slide"
        visible={printListOpen}
        onRequestClose={() => setPrintListOpen(false)}
      >
        <Pressable style={styles.listBackdrop} onPress={() => setPrintListOpen(false)}>
          <Pressable style={styles.listSheet} onPress={() => {}}>
            <Text style={styles.listTitle}>
              照片墙 {snapshot.prints.length}/{ROOM_PHOTO_WALL_LIMIT}
            </Text>
            {snapshot.prints.length === 0 ? (
              <Text style={styles.listEmpty}>墙上还空着，冲印一张挂上来吧</Text>
            ) : (
              <ScrollView contentContainerStyle={styles.listContent}>
                {snapshot.prints.map((print) => (
                  <Pressable
                    key={print.slotIndex}
                    accessibilityRole="button"
                    onPress={() => {
                      ensurePrintPhotoUrlFresh(print.slotIndex);
                      setPrintListOpen(false);
                      setActiveSlotIndex(print.slotIndex);
                    }}
                    style={styles.listRow}
                  >
                    {print.photoUrl ? (
                      <PrintPhotoImage
                        uri={print.photoUrl}
                        style={styles.listThumb}
                        onPhotoError={() => refreshPrintPhotoUrl(print.slotIndex)}
                        brokenLabel="读不到"
                      />
                    ) : (
                      <View style={[styles.listThumb, styles.listThumbEmpty]} />
                    )}
                    <View style={styles.listMeta}>
                      <Text numberOfLines={1} style={styles.listNote}>
                        {print.note || '未写手记的拍立得'}
                      </Text>
                      <Text style={styles.listDate}>
                        {new Date(print.createdAt).toLocaleDateString('zh-CN')} 冲印
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <PolaroidDetailSheet
        print={activePrint}
        onPhotoError={refreshPrintPhotoUrl}
        onClose={() => setActiveSlotIndex(null)}
        onSaveNote={(slotIndex, note) => {
          const decision = requestAccess('room_darkroom_print', '/room');
          if (decision.outcome !== 'allow') return;
          void updatePrintNote(slotIndex, note).then((ok) => {
            if (ok) {
              setActiveSlotIndex(null);
              showToast('背面手记已保存');
            } else {
              showToast('手记没保存成功，请检查网络后重试');
            }
          });
        }}
        onRemove={(slotIndex) => {
          const decision = requestAccess('room_darkroom_print', '/room');
          if (decision.outcome !== 'allow') return;
          void removeWallPrint(slotIndex).then((removed) => {
            if (removed) {
              setActiveSlotIndex(null);
              showToast('已从照片墙取下，原照片保留');
            } else {
              showToast('取下失败，请检查网络后重试');
            }
          });
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0C0907',
  },
  curtainVeil: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: 'rgba(16, 8, 5, 0.62)',
  },
  // Explicit 100% sizing: absoluteFill Image renders at intrinsic
  // asset size on Web instead of filling the screen.
  panoramaLayer: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    justifyContent: 'center',
  },
  panoramaFill: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%' },
  panoramaShade: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(12, 9, 7, 0.45)',
  },
  panorama: { width: '100%', aspectRatio: 16 / 9 },
  loadingOverlay: {
    zIndex: ROOM_LAYERS.loading,
    position: 'absolute',
    left: 0,
    right: 0,
    top: '62%',
    alignItems: 'center',
  },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(20, 14, 9, 0.78)',
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.28)',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  loadingText: {
    color: '#F3D39C',
    fontSize: 13,
    fontWeight: '600',
  },
  errorCard: {
    zIndex: ROOM_LAYERS.error,
    position: 'absolute',
    left: 24,
    right: 24,
    top: '36%',
    backgroundColor: 'rgba(28, 19, 12, 0.94)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.28)',
    padding: 20,
    gap: 10,
    alignItems: 'center',
  },
  errorTitle: { color: '#FFF9EE', fontSize: 16, fontWeight: '700' },
  errorDesc: { color: 'rgba(228,212,199,0.78)', fontSize: 12, textAlign: 'center' },
  topBar: {
    zIndex: ROOM_LAYERS.hud,
    position: 'absolute',
    left: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  hudGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  chatCapsule: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  mamaiCapsule: {
    borderColor: 'rgba(255, 173, 193, 0.45)',
  },
  capsuleAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
  },
  capsuleAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(243, 211, 156, 0.18)',
  },
  capsuleName: {
    maxWidth: 56,
  },
  demoBanner: {
    zIndex: ROOM_LAYERS.banner,
    position: 'absolute',
    left: 14,
    right: 14,
  },
  glassPillRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  glassPill: {
    borderRadius: 999,
    flexShrink: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: 'rgba(24, 17, 12, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.24)',
  },
  presenceDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  pillText: {
    flexShrink: 1,
    color: '#FFF9EE',
    fontSize: 12,
    fontWeight: '600',
  },
  pillAccent: {
    flexShrink: 1,
    color: '#F3D39C',
    fontSize: 12,
    fontWeight: '700',
  },
  bottomDock: {
    zIndex: ROOM_LAYERS.dock,
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
    gap: 8,
  },
  contextActionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  actionPill: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: 'rgba(24, 17, 12, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.35)',
  },
  actionPillText: {
    color: '#F3D39C',
    fontSize: 12,
    fontWeight: '700',
  },
  gestureHint: {
    color: 'rgba(255, 249, 238, 0.82)',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowRadius: 6,
    paddingHorizontal: 16,
  },
  toast: {
    zIndex: ROOM_LAYERS.toast,
    alignSelf: 'center',
    maxWidth: '92%',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: 'rgba(28, 19, 12, 0.94)',
    borderWidth: 1,
    borderColor: '#F59E2D',
  },
  toastText: {
    color: '#F3D39C',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  syncHint: {
    color: 'rgba(255, 214, 170, 0.9)',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
    textShadowColor: 'rgba(0, 0, 0, 0.65)',
    textShadowRadius: 6,
  },
  stationDock: {
    alignSelf: 'stretch',
    borderRadius: 20,
    backgroundColor: 'rgba(24, 17, 12, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.20)',
    paddingVertical: 6,
  },
  stationScroll: {
    paddingHorizontal: 8,
    gap: 6,
  },
  stationPill: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  stationPillActive: {
    backgroundColor: 'rgba(245, 158, 45, 0.24)',
    borderColor: '#F59E2D',
  },
  stationText: {
    color: 'rgba(255, 249, 238, 0.78)',
    fontSize: 12,
    fontWeight: '600',
  },
  stationTextActive: {
    color: '#F3D39C',
  },
  listBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(10,6,3,0.62)',
    paddingHorizontal: 12,
    paddingBottom: 16,
  },
  listSheet: {
    maxHeight: '78%',
    borderRadius: 24,
    backgroundColor: 'rgba(28, 19, 12, 0.97)',
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.28)',
    padding: 18,
    gap: 12,
  },
  listTitle: {
    color: '#FFF9EE',
    fontSize: 16,
    fontWeight: '700',
  },
  listEmpty: {
    color: 'rgba(228,212,199,0.78)',
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 20,
  },
  listContent: {
    gap: 8,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(243, 211, 156, 0.20)',
    borderRadius: 14,
    padding: 8,
  },
  listThumb: {
    width: 56,
    height: 42,
    borderRadius: 8,
  },
  listThumbEmpty: {
    backgroundColor: 'rgba(243, 211, 156, 0.18)',
  },
  listMeta: {
    flex: 1,
    gap: 2,
  },
  listNote: {
    color: '#FFF9EE',
    fontSize: 13,
    fontWeight: '600',
  },
  listDate: {
    color: 'rgba(228,212,199,0.66)',
    fontSize: 11,
  },
});
