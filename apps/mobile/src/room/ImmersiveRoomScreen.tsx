import { Ionicons } from '@expo/vector-icons';
import { EncodingType, readAsStringAsync } from 'expo-file-system/legacy';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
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
  type FilmFrame,
  type ResolvedRoomScene,
  type RoomAtmosphere,
  type RoomState,
} from '@/api/room';
import { useAuth } from '@/auth/AuthContext';
import { uploadLocalMedia } from '@/media/uploadLocalMedia';
import { colors, fonts, spacing } from '@/theme';
import { AtmosphereSheet } from './AtmosphereSheet';
import { FilmDarkroomModal } from './FilmDarkroomModal';
import { PhotoWallModal } from './PhotoWallModal';
import { resolveRoomScene, ROOM_SCENE_META } from './roomConfig';
import {
  computeBase64ByteLength,
  GLB_BRIDGE_CHUNK_CHARS,
  type GlbBridgeMeta,
} from './roomAssetLoader';
import RoomScene3DDom, { type WallPrintItem } from './RoomScene3DDom';
import {
  ROOM_STATION_ORDER,
  ROOM_STATIONS,
  type RoomPropActionId,
  type RoomStationId,
} from './roomStations';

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
  const [activeStation, setActiveStation] = useState<RoomStationId>('center');
  const [appActive, setAppActive] = useState(true);
  const [lampPulseKey, setLampPulseKey] = useState(0);
  const [toastText, setToastText] = useState<string | null>(null);
  const [atmosphereOpen, setAtmosphereOpen] = useState(false);
  const [darkroomOpen, setDarkroomOpen] = useState(false);
  const [photoWallOpen, setPhotoWallOpen] = useState(false);
  const [selectedPrintId, setSelectedPrintId] = useState<string | null>(null);

  const isJestEnv = Boolean(process.env.JEST_WORKER_ID);

  const displayedScene: ResolvedRoomScene = useMemo(
    () => resolveRoomScene(roomState.atmosphere),
    [roomState.atmosphere],
  );
  const sceneMeta = ROOM_SCENE_META[displayedScene];

  const showToast = useCallback((message: string) => {
    setToastText(message);
  }, []);

  useEffect(() => {
    if (!toastText) return undefined;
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
    if (authStatus !== 'authenticated') return undefined;
    let cancelled = false;
    void getRoomState(request)
      .then((next) => {
        if (!cancelled) {
          setRoomState(next);
        }
      })
      .catch(() => {
        // Keep solo local 3D sanctuary usable offline
      });
    return () => {
      cancelled = true;
    };
  }, [authStatus, request]);

  const currentUserIdRef = useRef(user?.id);
  useEffect(() => {
    currentUserIdRef.current = user?.id;
  }, [user?.id]);

  const glbTransferCacheRef = useRef<string | null>(null);
  useEffect(() => {
    return () => {
      glbTransferCacheRef.current = null;
    };
  }, []);

  const handleInitGlbRead = useCallback(async (nativeUri: string): Promise<GlbBridgeMeta> => {
    const isAllowed =
      (nativeUri.startsWith('asset:///www.bundle/') || nativeUri.startsWith('file:///')) &&
      nativeUri.endsWith('.glb') &&
      !nativeUri.includes('..');
    if (!isAllowed) {
      throw new Error('Unsupported native GLB URI');
    }
    const b64 = await readAsStringAsync(nativeUri, {
      encoding: EncodingType.Base64,
    });
    glbTransferCacheRef.current = b64;
    return {
      totalChars: b64.length,
      totalBytes: computeBase64ByteLength(b64),
      chunkChars: GLB_BRIDGE_CHUNK_CHARS,
    };
  }, []);

  const handleReadGlbChunk = useCallback(async (offset: number, length: number): Promise<string> => {
    const src = glbTransferCacheRef.current ?? '';
    const chunk = src.slice(offset, offset + length);
    if (offset + length >= src.length) {
      glbTransferCacheRef.current = null;
    }
    return chunk;
  }, []);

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
        setRoomState((prev) => ({
          ...prev,
          atmosphere: event.data.atmosphere,
        }));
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
  }, [accessToken, roomState.couple_id, roomState.paired, showToast]);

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

  const handlePropAction = useCallback(
    (action: RoomPropActionId, clipSlotIndex?: number) => {
      switch (action) {
        case 'warm_lamp':
          void handleLampTap();
          break;
        case 'film_canister':
          setDarkroomOpen(true);
          break;
        case 'photo_wall': {
          if (typeof clipSlotIndex === 'number' && roomState.prints.length > 0) {
            const matched =
              roomState.prints.find((p) => p.wall_slot_index % 11 === clipSlotIndex) ??
              roomState.prints[clipSlotIndex % roomState.prints.length];
            setSelectedPrintId(matched?.id ?? null);
          } else {
            setSelectedPrintId(null);
          }
          setPhotoWallOpen(true);
          break;
        }
        case 'diary_notebook':
          router.push('/emotion/diary');
          break;
        case 'mamai_shelf':
          router.push('/mamai');
          break;
        case 'window_atmosphere':
          setAtmosphereOpen(true);
          break;
        case 'entry_door':
          router.back();
          break;
      }
    },
    [handleLampTap, roomState.prints],
  );

  const handleSelectAtmosphere = useCallback(
    async (next: RoomAtmosphere) => {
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
    [authStatus, request, roomState.paired],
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

  const wallPrintItems: WallPrintItem[] = useMemo(
    () =>
      roomState.prints.slice(0, 11).map((p, idx) => ({
        id: p.id,
        photoUrl: p.photo_url,
        slotIndex: Number.isFinite(p.wall_slot_index) ? p.wall_slot_index : idx,
      })),
    [roomState.prints],
  );

  const stationMeta = ROOM_STATIONS[activeStation];

  return (
    <View style={styles.root}>
      {/* Full-Screen Baked 3D Immersive Room WebGL2 Canvas */}
      {!isJestEnv ? (
        <View style={StyleSheet.absoluteFill}>
          <RoomScene3DDom
            sceneMood={displayedScene}
            activeStation={activeStation}
            active={appActive}
            partnerInRoom={roomState.partner_in_room}
            lampPulseKey={lampPulseKey}
            prints={wallPrintItems}
            onStationChange={setActiveStation}
            onPropAction={handlePropAction}
            onInitGlbRead={handleInitGlbRead}
            onReadGlbChunk={handleReadGlbChunk}
            dom={{
              scrollEnabled: false,
              bounces: false,
              overScrollMode: 'never',
              style: styles.domView,
            }}
          />
        </View>
      ) : null}

      {/* Top Minimal Floating HUD */}
      <View
        pointerEvents="box-none"
        style={[styles.topHud, { paddingTop: Math.max(insets.top, 12) + 6 }]}
      >
        <View style={styles.leftRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="离开房间"
            onPress={() => router.back()}
            style={styles.hudPill}
          >
            <Ionicons name="chevron-back" size={17} color={colors.ink} />
            <Text style={styles.hudPillText}>离开房间</Text>
          </Pressable>

          {activeStation !== 'center' ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="退回全屋环视"
              onPress={() => setActiveStation('center')}
              style={styles.backCenterPill}
            >
              <Ionicons name="scan-outline" size={14} color={colors.amberBright} />
              <Text style={styles.backCenterText}>退回全屋环视</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.topRightHud}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="窗景与氛围"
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
            accessibilityRole="button"
            accessibilityLabel="胶片暗盒"
            onPress={() => setDarkroomOpen(true)}
            style={styles.hudIconBtn}
          >
            <Ionicons name="film-outline" size={17} color={colors.amberBright} />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="去聊天"
            onPress={() => router.push('/conversation')}
            style={styles.hudIconBtn}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={17} color={colors.amberBright} />
          </Pressable>
        </View>
      </View>

      {/* Optional Lingering Lamp Glow / Resonance Toast */}
      {toastText || partnerLampGlow ? (
        <View pointerEvents="none" style={styles.toastWrap}>
          <View style={styles.toastPill}>
            <Ionicons name="sparkles" size={13} color={colors.amberBright} />
            <Text style={styles.toastLabel}>{toastText || partnerLampGlow}</Text>
          </View>
        </View>
      ) : null}

      {/* Contextual Diegetic Action Bar & Spatial Station Switcher */}
      <View
        pointerEvents="box-none"
        style={[styles.bottomDock, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}
      >
        {activeStation === 'desk' ? (
          <View style={styles.contextActionsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void handleLampTap()}
              style={styles.actionPill}
            >
              <Ionicons name="bulb-outline" size={14} color={colors.amberBright} />
              <Text style={styles.actionPillText}>书桌暖灯共鸣</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setDarkroomOpen(true)}
              style={styles.actionPill}
            >
              <Ionicons name="film-outline" size={14} color={colors.amberBright} />
              <Text style={styles.actionPillText}>显影冲印胶片</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/emotion/diary')}
              style={styles.actionPill}
            >
              <Ionicons name="book-outline" size={14} color={colors.amberBright} />
              <Text style={styles.actionPillText}>写私密日记</Text>
            </Pressable>
          </View>
        ) : null}

        {activeStation === 'bookshelf' ? (
          <View style={styles.contextActionsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/mamai')}
              style={styles.actionPill}
            >
              <Ionicons name="sparkles-outline" size={14} color={colors.amberBright} />
              <Text style={styles.actionPillText}>找麦麦聊聊</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/emotion/diary')}
              style={styles.actionPill}
            >
              <Ionicons name="journal-outline" size={14} color={colors.amberBright} />
              <Text style={styles.actionPillText}>打开私密手账</Text>
            </Pressable>
          </View>
        ) : null}

        {activeStation === 'photowall' ? (
          <View style={styles.contextActionsRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSelectedPrintId(null);
                setPhotoWallOpen(true);
              }}
              style={styles.actionPill}
            >
              <Ionicons name="images-outline" size={14} color={colors.amberBright} />
              <Text style={styles.actionPillText}>翻看晾片手记</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setDarkroomOpen(true)}
              style={styles.actionPill}
            >
              <Ionicons name="aperture-outline" size={14} color={colors.amberBright} />
              <Text style={styles.actionPillText}>冲印新相纸</Text>
            </Pressable>
          </View>
        ) : null}

        <Text style={styles.gestureHint}>{stationMeta.hint}</Text>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dockScroll}
        >
          {ROOM_STATION_ORDER.map((stId) => {
            const st = ROOM_STATIONS[stId];
            const selected = stId === activeStation;
            return (
              <Pressable
                key={stId}
                accessibilityRole="button"
                onPress={() => setActiveStation(stId)}
                style={[styles.dockChip, selected && styles.dockChipActive]}
              >
                <Text style={[styles.dockChipText, selected && styles.dockChipTextActive]}>
                  {st.label}
                </Text>
              </Pressable>
            );
          })}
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
    backgroundColor: '#120E0B',
  },
  domView: {
    flex: 1,
    backgroundColor: '#120E0B',
    ...(Platform.OS === 'web' ? { width: '100%', height: '100%' } : {}),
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
    zIndex: 20,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topRightHud: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  hudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(18, 14, 11, 0.74)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.30)',
  },
  hudPillText: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  backCenterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(221, 161, 94, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.48)',
  },
  backCenterText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  hudIconBtn: {
    width: 35,
    height: 35,
    borderRadius: 18,
    backgroundColor: 'rgba(18, 14, 11, 0.74)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.30)',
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
    zIndex: 25,
  },
  toastPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(22, 18, 15, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.42)',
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
    gap: 8,
    zIndex: 20,
  },
  contextActionsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: spacing.x4,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(28, 21, 16, 0.84)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.44)',
  },
  actionPillText: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 11,
    fontWeight: '600',
  },
  gestureHint: {
    color: 'rgba(242, 235, 225, 0.76)',
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: spacing.x4,
  },
  dockScroll: {
    paddingHorizontal: spacing.x4,
    gap: 7,
  },
  dockChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: 'rgba(18, 14, 11, 0.74)',
    borderWidth: 1,
    borderColor: 'rgba(221, 161, 94, 0.25)',
  },
  dockChipActive: {
    backgroundColor: 'rgba(221, 161, 94, 0.26)',
    borderColor: colors.amberBright,
  },
  dockChipText: {
    color: colors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
  },
  dockChipTextActive: {
    color: colors.amberBright,
  },
});
