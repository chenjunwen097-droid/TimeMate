'use dom';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

import type { ResolvedRoomScene } from '@/api/room';
import {
  resolveMeshInteraction,
  ROOM_STATIONS,
  softClampAngle,
  type RoomPropActionId,
  type RoomStationId,
} from './roomStations';

export interface WallPrintItem {
  id: string;
  photoUrl: string;
  slotIndex: number;
}

export interface RoomScene3DDomProps {
  sceneMood: ResolvedRoomScene;
  activeStation: RoomStationId;
  active: boolean;
  partnerInRoom: boolean;
  lampPulseKey: number;
  prints: WallPrintItem[];
  onStationChange: (station: RoomStationId) => void;
  onPropAction: (action: RoomPropActionId, clipSlotIndex?: number) => void;
  dom?: import('expo/dom').DOMProps;
}

interface MoodRigPreset {
  bgHex: string;
  fogDensity: number;
  lightMapIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  winDirColor: string;
  winDirIntensity: number;
  lampPointIntensity: number;
  lampBulbEmissive: number;
}

const MOOD_PRESETS: Record<ResolvedRoomScene, MoodRigPreset> = {
  warm_lamp: {
    bgHex: '#120E0B',
    fogDensity: 0.018,
    lightMapIntensity: 7.8,
    hemiSky: '#3A281A',
    hemiGround: '#18110C',
    hemiIntensity: 0.22,
    winDirColor: '#4E6FA8',
    winDirIntensity: 0.12,
    lampPointIntensity: 1.55,
    lampBulbEmissive: 1.9,
  },
  rainy_night: {
    bgHex: '#101318',
    fogDensity: 0.022,
    lightMapIntensity: 7.2,
    hemiSky: '#2C3D55',
    hemiGround: '#16120F',
    hemiIntensity: 0.28,
    winDirColor: '#6B93C8',
    winDirIntensity: 0.26,
    lampPointIntensity: 1.5,
    lampBulbEmissive: 1.85,
  },
  morning_glow: {
    bgHex: '#241D17',
    fogDensity: 0.012,
    lightMapIntensity: 3.6,
    hemiSky: '#FFE5B8',
    hemiGround: '#4A3828',
    hemiIntensity: 0.95,
    winDirColor: '#FFD699',
    winDirIntensity: 1.35,
    lampPointIntensity: 0.65,
    lampBulbEmissive: 0.9,
  },
  sunny_afternoon: {
    bgHex: '#2B251F',
    fogDensity: 0.008,
    lightMapIntensity: 1.8,
    hemiSky: '#E6F2FF',
    hemiGround: '#6B5440',
    hemiIntensity: 1.45,
    winDirColor: '#FFF8E8',
    winDirIntensity: 1.85,
    lampPointIntensity: 0.0,
    lampBulbEmissive: 0.08,
  },
  sunset_blush: {
    bgHex: '#221614',
    fogDensity: 0.015,
    lightMapIntensity: 4.8,
    hemiSky: '#FF9E7D',
    hemiGround: '#38241C',
    hemiIntensity: 0.78,
    winDirColor: '#FF7E5F',
    winDirIntensity: 1.25,
    lampPointIntensity: 1.15,
    lampBulbEmissive: 1.5,
  },
};

function resolveGlbUrl(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const asset = require('../../assets/room/immersive-room.glb');
  if (typeof asset === 'string') return asset;
  if (asset && typeof asset === 'object' && 'uri' in asset && typeof asset.uri === 'string') {
    return asset.uri;
  }
  return String(asset);
}

function createHaloTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0.0, 'rgba(255, 214, 130, 0.78)');
    grad.addColorStop(0.35, 'rgba(255, 168, 68, 0.34)');
    grad.addColorStop(0.72, 'rgba(235, 128, 36, 0.08)');
    grad.addColorStop(1.0, 'rgba(235, 128, 36, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function paintWeatherSky(
  ctx: CanvasRenderingContext2D,
  mood: ResolvedRoomScene,
  elapsed: number,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const grad = ctx.createLinearGradient(0, 0, 0, h);

  if (mood === 'morning_glow') {
    grad.addColorStop(0.0, '#4E6C96');
    grad.addColorStop(0.55, '#C89B7B');
    grad.addColorStop(1.0, '#FFE0AE');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    const sunGrad = ctx.createRadialGradient(w * 0.62, h * 0.72, 8, w * 0.62, h * 0.72, w * 0.45);
    sunGrad.addColorStop(0, 'rgba(255, 244, 206, 0.85)');
    sunGrad.addColorStop(1, 'rgba(255, 210, 150, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, w, h);
  } else if (mood === 'sunny_afternoon') {
    grad.addColorStop(0.0, '#3D7CC9');
    grad.addColorStop(0.65, '#7BB3EB');
    grad.addColorStop(1.0, '#C7E3FA');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
    for (let i = 0; i < 4; i += 1) {
      const cx = ((i * 140 + elapsed * 14) % (w + 160)) - 80;
      const cy = h * (0.24 + (i % 3) * 0.14);
      ctx.beginPath();
      ctx.ellipse(cx, cy, 56, 20, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 32, cy - 8, 42, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mood === 'sunset_blush') {
    grad.addColorStop(0.0, '#2B2240');
    grad.addColorStop(0.48, '#8E4356');
    grad.addColorStop(0.82, '#E27A58');
    grad.addColorStop(1.0, '#FFB978');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  } else {
    // rainy_night
    grad.addColorStop(0.0, '#090F1C');
    grad.addColorStop(0.65, '#121E33');
    grad.addColorStop(1.0, '#1B283D');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Distant blurred warm city bokeh
    const bokehPositions = [
      [0.18, 0.72, 22],
      [0.34, 0.78, 16],
      [0.52, 0.70, 26],
      [0.71, 0.76, 18],
      [0.84, 0.68, 20],
    ];
    for (const [bx, by, br] of bokehPositions) {
      const bg = ctx.createRadialGradient(w * bx, h * by, 1, w * bx, h * by, br);
      bg.addColorStop(0, 'rgba(255, 192, 108, 0.55)');
      bg.addColorStop(1, 'rgba(255, 160, 72, 0)');
      ctx.fillStyle = bg;
      ctx.fillRect(w * bx - br, h * by - br, br * 2, br * 2);
    }

    // Diagonal rain streaks sliding across the night window
    ctx.strokeStyle = 'rgba(186, 214, 248, 0.36)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 38; i += 1) {
      const rx = ((i * 73 + elapsed * 42) % (w + 40)) - 20;
      const ry = ((i * 97 + elapsed * (190 + (i % 5) * 28)) % (h + 60)) - 30;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 5, ry + 26);
      ctx.stroke();
    }
  }
}

export default function RoomScene3DDom({
  sceneMood,
  activeStation,
  active,
  partnerInRoom,
  lampPulseKey,
  prints,
  onStationChange,
  onPropAction,
}: RoomScene3DDomProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webgl2Supported] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  });

  const moodRef = useRef<ResolvedRoomScene>(sceneMood);
  const stationRef = useRef<RoomStationId>(activeStation);
  const activeRef = useRef<boolean>(active);
  const partnerRef = useRef<boolean>(partnerInRoom);
  const printsRef = useRef<WallPrintItem[]>(prints);
  const onStationChangeRef = useRef(onStationChange);
  const onPropActionRef = useRef(onPropAction);

  const runtimeRef = useRef<{
    goToStation: (next: RoomStationId) => void;
    applyMood: (mood: ResolvedRoomScene) => void;
    triggerLampResonancePulse: () => void;
    syncWallPrints: (items: WallPrintItem[]) => void;
    setLoopActive: (running: boolean) => void;
  } | null>(null);

  useEffect(() => {
    onStationChangeRef.current = onStationChange;
    onPropActionRef.current = onPropAction;
  }, [onStationChange, onPropAction]);

  useEffect(() => {
    moodRef.current = sceneMood;
    runtimeRef.current?.applyMood(sceneMood);
  }, [sceneMood]);

  useEffect(() => {
    stationRef.current = activeStation;
    runtimeRef.current?.goToStation(activeStation);
  }, [activeStation]);

  useEffect(() => {
    partnerRef.current = partnerInRoom;
  }, [partnerInRoom]);

  useEffect(() => {
    if (lampPulseKey > 0) {
      runtimeRef.current?.triggerLampResonancePulse();
    }
  }, [lampPulseKey]);

  useEffect(() => {
    printsRef.current = prints;
    runtimeRef.current?.syncWallPrints(prints);
  }, [prints]);

  useEffect(() => {
    activeRef.current = active;
    runtimeRef.current?.setLoopActive(active);
  }, [active]);

  useEffect(() => {
    if (!webgl2Supported) return undefined;
    const container = containerRef.current;
    if (!container) return undefined;

    let disposed = false;
    const width = container.clientWidth || window.innerWidth || 390;
    const height = container.clientHeight || window.innerHeight || 844;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#120E0B');
    scene.fog = new THREE.FogExp2('#120E0B', 0.018);

    const camera = new THREE.PerspectiveCamera(52, width / height, 0.06, 22);
    camera.rotation.order = 'YXZ';

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping ?? THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = false; // 90%+ soft shadows come from our 2048x2048 Cycles Lightmap!

    container.innerHTML = '';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    // Lightweight dynamic rig: Hemisphere + Window Directional + 1 Hero Warm Desk Lamp PointLight
    const hemiLight = new THREE.HemisphereLight('#3A281A', '#18110C', 0.22);
    scene.add(hemiLight);

    const winDirLight = new THREE.DirectionalLight('#4E6FA8', 0.12);
    winDirLight.position.set(-0.35, 2.35, -3.2);
    scene.add(winDirLight);

    const lampPointLight = new THREE.PointLight('#FFA646', 1.55, 3.8, 1.8);
    lampPointLight.position.set(0.03, 1.01, -1.64);
    scene.add(lampPointLight);

    const candlePointLight = new THREE.PointLight('#FF9838', 0.42, 1.8, 2.0);
    candlePointLight.position.set(-0.26, 0.56, 0.80);
    scene.add(candlePointLight);

    const haloTex = createHaloTexture();
    const lampHaloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.62,
    });
    const lampHaloSprite = new THREE.Sprite(lampHaloMat);
    lampHaloSprite.position.copy(lampPointLight.position);
    lampHaloSprite.scale.set(0.58, 0.58, 1);
    scene.add(lampHaloSprite);

    // Subtle rising warm steam puffs above the coffee-table ceramic mug
    const steamPuffs: THREE.Sprite[] = [];
    for (let i = 0; i < 3; i += 1) {
      const sm = new THREE.SpriteMaterial({
        map: haloTex,
        color: '#F5E6D3',
        transparent: true,
        depthWrite: false,
        opacity: 0.12,
      });
      const sp = new THREE.Sprite(sm);
      sp.scale.set(0.07, 0.09, 1);
      sp.position.set(-0.46, 0.55 + i * 0.05, 0.72);
      scene.add(sp);
      steamPuffs.push(sp);
    }

    // Dynamic weather sky canvas for non-warm_lamp diurnal scenes
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 512;
    skyCanvas.height = 512;
    const skyCtx = skyCanvas.getContext('2d');
    const dynamicSkyTex = new THREE.CanvasTexture(skyCanvas);
    dynamicSkyTex.colorSpace = THREE.SRGBColorSpace;

    // Scene references populated after GLB load
    const lightmappedMats: THREE.MeshStandardMaterial[] = [];
    const clickableMeshes: THREE.Object3D[] = [];
    const polaroidPivots: THREE.Object3D[] = [];
    const polaroidPhotoMeshes: Map<number, THREE.Mesh> = new Map();
    const defaultPolaroidTex: Map<number, THREE.Texture | null> = new Map();
    let catNode: THREE.Object3D | null = null;
    let catBaseScaleY = 1;
    let lampBulbMat: THREE.MeshStandardMaterial | null = null;
    let candleFlameNode: THREE.Object3D | null = null;
    let nightSkyMat: THREE.MeshStandardMaterial | null = null;
    let bakedNightSkyTex: THREE.Texture | null = null;
    let resonanceBoost = 0;

    const applyMoodToRig = (mood: ResolvedRoomScene) => {
      const p = MOOD_PRESETS[mood] ?? MOOD_PRESETS.warm_lamp;
      scene.background = new THREE.Color(p.bgHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.set(p.bgHex);
        scene.fog.density = p.fogDensity;
      }
      hemiLight.color.set(p.hemiSky);
      hemiLight.groundColor.set(p.hemiGround);
      hemiLight.intensity = p.hemiIntensity;
      winDirLight.color.set(p.winDirColor);
      winDirLight.intensity = p.winDirIntensity;
      lampPointLight.intensity = p.lampPointIntensity;
      candlePointLight.intensity = mood === 'sunny_afternoon' ? 0.05 : 0.42;
      lampHaloMat.opacity = mood === 'sunny_afternoon' ? 0.0 : 0.58;

      for (const mat of lightmappedMats) {
        mat.lightMapIntensity = p.lightMapIntensity;
      }
      if (lampBulbMat) {
        lampBulbMat.emissiveIntensity = p.lampBulbEmissive;
      }
      if (nightSkyMat) {
        if (mood === 'warm_lamp' && bakedNightSkyTex) {
          nightSkyMat.map = bakedNightSkyTex;
          nightSkyMat.emissiveMap = bakedNightSkyTex;
          nightSkyMat.emissiveIntensity = 1.65;
        } else {
          if (skyCtx) paintWeatherSky(skyCtx, mood, 0);
          dynamicSkyTex.needsUpdate = true;
          nightSkyMat.map = dynamicSkyTex;
          nightSkyMat.emissiveMap = dynamicSkyTex;
          nightSkyMat.emissiveIntensity = mood === 'sunny_afternoon' ? 1.15 : 1.35;
        }
        nightSkyMat.needsUpdate = true;
      }
    };

    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin('anonymous');
    const loadedPrintUrls = new Map<number, string>();

    const syncPrintsToMeshes = (items: WallPrintItem[]) => {
      const bySlot = new Map<number, string>();
      items.forEach((item, idx) => {
        const slot = Number.isFinite(item.slotIndex) ? item.slotIndex % 11 : idx % 11;
        if (!bySlot.has(slot) && item.photoUrl) {
          bySlot.set(slot, item.photoUrl);
        }
      });

      polaroidPhotoMeshes.forEach((mesh, slotIdx) => {
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const desiredUrl = bySlot.get(slotIdx);
        if (!desiredUrl) {
          if (loadedPrintUrls.has(slotIdx)) {
            loadedPrintUrls.delete(slotIdx);
            mat.map = defaultPolaroidTex.get(slotIdx) ?? null;
            mat.needsUpdate = true;
          }
          return;
        }
        if (loadedPrintUrls.get(slotIdx) === desiredUrl) return;
        loadedPrintUrls.set(slotIdx, desiredUrl);
        texLoader.load(
          desiredUrl,
          (tex) => {
            if (disposed) {
              tex.dispose();
              return;
            }
            tex.colorSpace = THREE.SRGBColorSpace;
            mat.map = tex;
            mat.needsUpdate = true;
          },
          undefined,
          () => {
            // Keep warm fallback Polaroid texture if offline
          },
        );
      });
    };

    // --- Camera Graph State Machine (vFOV = 52°, 360° Center + Spline Dolly) ---
    const computeBaseAngles = (
      pos: [number, number, number],
      lookAt: [number, number, number],
    ) => {
      const dummy = new THREE.PerspectiveCamera();
      dummy.rotation.order = 'YXZ';
      dummy.position.set(...pos);
      dummy.lookAt(...lookAt);
      return { yaw: dummy.rotation.y, pitch: dummy.rotation.x };
    };

    let currentStation = ROOM_STATIONS[stationRef.current] ?? ROOM_STATIONS.center;
    camera.position.set(...currentStation.position);
    camera.fov = currentStation.fov;
    camera.updateProjectionMatrix();

    let baseAngles = computeBaseAngles(currentStation.position, currentStation.lookAt);
    let targetYawOffset = 0;
    let targetPitchOffset = 0;
    let currentYaw = baseAngles.yaw;
    let currentPitch = baseAngles.pitch;
    camera.rotation.set(currentPitch, currentYaw, 0, 'YXZ');

    let dollyCurve: THREE.CatmullRomCurve3 | null = null;
    let dollyProgress = 1;
    let dollyStartFov = camera.fov;
    let dollyEndFov = camera.fov;
    let dollyStartYaw = currentYaw;
    let dollyEndYaw = currentYaw;
    let dollyStartPitch = currentPitch;
    let dollyEndPitch = currentPitch;

    const goToStation = (nextId: RoomStationId) => {
      const next = ROOM_STATIONS[nextId] ?? ROOM_STATIONS.center;
      if (
        next.id === currentStation.id &&
        dollyProgress >= 1 &&
        Math.abs(targetYawOffset) < 0.015
      ) {
        return;
      }
      const startPt = camera.position.clone();
      const endPt = new THREE.Vector3(...next.position);
      const midPt = startPt.clone().lerp(endPt, 0.5);
      midPt.y += 0.06;

      dollyCurve = new THREE.CatmullRomCurve3([startPt, midPt, endPt]);
      dollyProgress = 0;
      dollyStartFov = camera.fov;
      dollyEndFov = next.fov;

      const nextBase = computeBaseAngles(next.position, next.lookAt);
      dollyStartYaw = currentYaw;
      const deltaYaw = Math.atan2(
        Math.sin(nextBase.yaw - currentYaw),
        Math.cos(nextBase.yaw - currentYaw),
      );
      dollyEndYaw = currentYaw + deltaYaw;
      dollyStartPitch = currentPitch;
      dollyEndPitch = nextBase.pitch;

      currentStation = next;
      baseAngles = nextBase;
      targetYawOffset = 0;
      targetPitchOffset = 0;
    };

    // Load Baked Mobile GLB
    const loader = new GLTFLoader();
    loader.load(
      resolveGlbUrl(),
      (gltf) => {
        if (disposed) return;
        const root = gltf.scene;
        const seenMats = new Set<THREE.Material>();

        root.traverse((obj) => {
          if (obj.name === 'Hero_AI01_SleepingCat') {
            catNode = obj;
            catBaseScaleY = obj.scale.y;
          } else if (obj.name === 'Socket_Lamp_Bulb') {
            const worldPos = new THREE.Vector3();
            obj.getWorldPosition(worldPos);
            lampPointLight.position.copy(worldPos);
            lampHaloSprite.position.copy(worldPos);
          } else if (obj.name === 'LIB03_InnerCandleFlame') {
            candleFlameNode = obj;
          } else if (obj.name.startsWith('Socket_Wall_Clip_')) {
            polaroidPivots.push(obj);
          }

          if ((obj as THREE.Mesh).isMesh) {
            const mesh = obj as THREE.Mesh;
            clickableMeshes.push(mesh);

            if (mesh.name.startsWith('PolaroidPhoto_')) {
              const m = /(\d+)$/.exec(mesh.name);
              if (m) {
                const idx = Math.max(0, parseInt(m[1], 10) - 1);
                mesh.material = (mesh.material as THREE.MeshStandardMaterial).clone();
                polaroidPhotoMeshes.set(idx, mesh);
                defaultPolaroidTex.set(idx, (mesh.material as THREE.MeshStandardMaterial).map);
              }
            }

            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const rawMat of mats) {
              if (!rawMat || seenMats.has(rawMat)) continue;
              seenMats.add(rawMat);
              const std = rawMat as THREE.MeshStandardMaterial;

              if (std.name === 'Mat_BulbCore') {
                lampBulbMat = std;
              } else if (std.name === 'Mat_NightSkyTex') {
                nightSkyMat = std;
                bakedNightSkyTex = std.map;
              }

              // Convert Blender's embedded glTF Occlusion slot (TEXCOORD_1) into full RGB Cycles Lightmap!
              if (std.aoMap) {
                const lm = std.aoMap;
                lm.colorSpace = THREE.SRGBColorSpace;
                lm.channel = 1;
                std.lightMap = lm;
                std.lightMapIntensity = MOOD_PRESETS[moodRef.current].lightMapIntensity;
                std.aoMap = null;
                std.needsUpdate = true;
                lightmappedMats.push(std);
              }
            }
          }
        });

        scene.add(root);
        applyMoodToRig(moodRef.current);
        syncPrintsToMeshes(printsRef.current);
      },
      undefined,
      () => {
        // Keep background room shell gracefully if asset load fails
      },
    );

    // Touch / Pointer Gesture & Diegetic Raycasting (Zero Floating Dots!)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const activePointers = new Map<number, { x: number; y: number }>();
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let totalDrag = 0;
    let initialPinchDist = 0;

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        downX = e.clientX;
        downY = e.clientY;
        lastX = e.clientX;
        lastY = e.clientY;
        totalDrag = 0;
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        initialPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2 && initialPinchDist > 20) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (dist < initialPinchDist * 0.72 && currentStation.id !== 'center') {
          initialPinchDist = 0;
          goToStation('center');
          onStationChangeRef.current('center');
        }
        return;
      }

      if (activePointers.size !== 1) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      totalDrag += Math.hypot(dx, dy);

      const sensitivity = 0.0044;
      targetYawOffset += dx * sensitivity;
      targetPitchOffset += dy * sensitivity;

      if (currentStation.yawLimitDeg !== null) {
        const maxYaw = THREE.MathUtils.degToRad(currentStation.yawLimitDeg);
        targetYawOffset = softClampAngle(targetYawOffset, -maxYaw, maxYaw);
      }
      const minPitch = THREE.MathUtils.degToRad(currentStation.pitchMinDeg);
      const maxPitch = THREE.MathUtils.degToRad(currentStation.pitchMaxDeg);
      targetPitchOffset = softClampAngle(targetPitchOffset, minPitch, maxPitch);
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasSingle = activePointers.size === 1;
      activePointers.delete(e.pointerId);
      if (!wasSingle) return;

      if (totalDrag < 10 && Math.hypot(e.clientX - downX, e.clientY - downY) < 10) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointerNdc.x = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
        pointerNdc.y = -((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1;
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObjects(clickableMeshes, false);

        for (const hit of hits) {
          const chain: string[] = [];
          let cur: THREE.Object3D | null = hit.object;
          while (cur) {
            if (cur.name) chain.push(cur.name);
            cur = cur.parent;
          }
          const resolved = resolveMeshInteraction(chain);
          if (!resolved) continue;

          // Tapping the warm desk lamp always ripples Warm Lamp Resonance immediately!
          if (resolved.propAction === 'warm_lamp') {
            if (currentStation.id !== 'desk') {
              goToStation('desk');
              onStationChangeRef.current('desk');
            }
            onPropActionRef.current('warm_lamp');
            break;
          }

          // First tap from a different station glides smoothly to that station;
          // tapping the hero prop while already at its station triggers its action!
          if (currentStation.id !== resolved.station) {
            goToStation(resolved.station);
            onStationChangeRef.current(resolved.station);
          } else if (resolved.propAction) {
            onPropActionRef.current(resolved.propAction, resolved.clipSlotIndex);
          }
          break;
        }
      }
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onResize = () => {
      const nw = container.clientWidth || window.innerWidth || 390;
      const nh = container.clientHeight || window.innerHeight || 844;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener('resize', onResize);

    // 60fps Render Loop with Automatic Background & Route Suspension
    let rafId = 0;
    let loopRunning = activeRef.current && !document.hidden;
    const clock = new THREE.Clock();
    let skyTimer = 0;

    const animate = () => {
      if (!loopRunning || disposed) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      // 1. Spline Dolly or Damped Look-Around
      if (dollyProgress < 1 && dollyCurve) {
        dollyProgress = Math.min(1, dollyProgress + dt / 0.58);
        const ease = 1 - Math.pow(1 - dollyProgress, 3);
        camera.position.copy(dollyCurve.getPointAt(ease));
        camera.fov = THREE.MathUtils.lerp(dollyStartFov, dollyEndFov, ease);
        camera.updateProjectionMatrix();
        currentYaw = THREE.MathUtils.lerp(dollyStartYaw, dollyEndYaw, ease);
        currentPitch = THREE.MathUtils.lerp(dollyStartPitch, dollyEndPitch, ease);
      } else {
        if (currentStation.yawLimitDeg !== null) {
          const maxYaw = THREE.MathUtils.degToRad(currentStation.yawLimitDeg);
          if (targetYawOffset > maxYaw) targetYawOffset = THREE.MathUtils.lerp(targetYawOffset, maxYaw, 8 * dt);
          if (targetYawOffset < -maxYaw) targetYawOffset = THREE.MathUtils.lerp(targetYawOffset, -maxYaw, 8 * dt);
        }
        const minP = THREE.MathUtils.degToRad(currentStation.pitchMinDeg);
        const maxP = THREE.MathUtils.degToRad(currentStation.pitchMaxDeg);
        if (targetPitchOffset > maxP) targetPitchOffset = THREE.MathUtils.lerp(targetPitchOffset, maxP, 8 * dt);
        if (targetPitchOffset < minP) targetPitchOffset = THREE.MathUtils.lerp(targetPitchOffset, minP, 8 * dt);

        const damp = 1 - Math.exp(-11 * dt);
        currentYaw = THREE.MathUtils.lerp(currentYaw, baseAngles.yaw + targetYawOffset, damp);
        currentPitch = THREE.MathUtils.lerp(currentPitch, baseAngles.pitch + targetPitchOffset, damp);
      }
      camera.rotation.set(currentPitch, currentYaw, 0, 'YXZ');

      // 2. Sleeping Ginger-White Cat gentle breathing rise & fall
      if (catNode) {
        const breath = Math.sin(elapsed * 1.85);
        catNode.scale.y = catBaseScaleY * (1.0 + breath * 0.028);
      }

      // 3. Hanging Polaroids gentle breeze pendulum
      for (let i = 0; i < polaroidPivots.length; i += 1) {
        polaroidPivots[i].rotation.z = Math.sin(elapsed * 1.1 + i * 0.85) * 0.022;
      }

      // 4. Steaming ceramic mug puffs & inner candle micro-flicker
      for (let i = 0; i < steamPuffs.length; i += 1) {
        const cyc = (elapsed * 0.36 + i * 0.33) % 1;
        const sp = steamPuffs[i];
        sp.position.y = 0.53 + cyc * 0.16;
        sp.position.x = -0.46 + Math.sin(elapsed * 1.8 + i) * 0.012;
        (sp.material as THREE.SpriteMaterial).opacity = Math.sin(cyc * Math.PI) * 0.16;
      }
      if (candleFlameNode) {
        const flk = 1.0 + Math.sin(elapsed * 9.5) * 0.06 + Math.cos(elapsed * 14.2) * 0.04;
        candleFlameNode.scale.y = 1.75 * flk;
      }

      // 5. Warm Lamp Resonance ripple & co-presence twin-glow breath
      if (resonanceBoost > 0.001) {
        resonanceBoost = Math.max(0, resonanceBoost - dt * 1.15);
      }
      const preset = MOOD_PRESETS[moodRef.current];
      if (preset.lampPointIntensity > 0) {
        const coPresenceBreath = partnerRef.current ? 0.14 + Math.sin(elapsed * 2.6) * 0.08 : 0;
        const pulseScale = 1.0 + Math.sin(elapsed * 2.1) * 0.03 + resonanceBoost * 0.45 + coPresenceBreath;
        lampHaloSprite.scale.set(0.58 * pulseScale, 0.58 * pulseScale, 1);
        lampPointLight.intensity = preset.lampPointIntensity * (1.0 + resonanceBoost * 0.65 + coPresenceBreath * 0.5);
      }

      // 6. Animate weather sky canvas at ~20fps when in cloudy / rainy scenes
      if (moodRef.current === 'rainy_night' || moodRef.current === 'sunny_afternoon') {
        skyTimer += dt;
        if (skyTimer >= 0.05 && skyCtx) {
          skyTimer = 0;
          paintWeatherSky(skyCtx, moodRef.current, elapsed);
          dynamicSkyTex.needsUpdate = true;
        }
      }

      renderer.render(scene, camera);
    };

    const setLoopActive = (shouldRun: boolean) => {
      const next = shouldRun && !document.hidden;
      if (next && !loopRunning) {
        loopRunning = true;
        clock.getDelta();
        rafId = requestAnimationFrame(animate);
      } else if (!next && loopRunning) {
        loopRunning = false;
        cancelAnimationFrame(rafId);
      }
    };

    const onVisibilityChange = () => {
      setLoopActive(activeRef.current);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    runtimeRef.current = {
      goToStation,
      applyMood: applyMoodToRig,
      triggerLampResonancePulse: () => {
        resonanceBoost = 1.0;
      },
      syncWallPrints: syncPrintsToMeshes,
      setLoopActive,
    };

    if (loopRunning) {
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      loopRunning = false;
      cancelAnimationFrame(rafId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      haloTex.dispose();
      dynamicSkyTex.dispose();
      renderer.dispose();
    };
  }, [webgl2Supported]);

  return (
    <div
      ref={containerRef}
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        backgroundColor: '#120E0B',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {!webgl2Supported ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 28,
            color: '#E6D8C8',
            fontSize: 14,
            textAlign: 'center',
            backgroundColor: '#16120F',
          }}
        >
          当前设备环境未启用硬件 WebGL2，可在真机或现代浏览器中体验完整 3D 沉浸房间。
        </div>
      ) : null}
    </div>
  );
}
