'use dom';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

import type { ResolvedRoomScene } from '@/api/room';
import { loadRoomGlbBuffer, type GlbBridgeMeta } from './roomAssetLoader';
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
  onInitGlbRead?: (nativeUri: string) => Promise<GlbBridgeMeta>;
  onReadGlbChunk?: (offset: number, length: number) => Promise<string>;
  dom?: import('expo/dom').DOMProps;
}

interface MoodRigPreset {
  bgHex: string;
  fogDensity: number;
  lightMapIntensity: number;
  envIntensity: number;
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
    fogDensity: 0.008,
    lightMapIntensity: 2.30,
    envIntensity: 0.38,
    hemiSky: '#FFD298',
    hemiGround: '#5A3B22',
    hemiIntensity: 0.15,
    winDirColor: '#8CA8D8',
    winDirIntensity: 0.14,
    lampPointIntensity: 1.38,
    lampBulbEmissive: 3.2,
  },
  rainy_night: {
    bgHex: '#101318',
    fogDensity: 0.010,
    lightMapIntensity: 2.05,
    envIntensity: 0.36,
    hemiSky: '#B8CCE6',
    hemiGround: '#4A3828',
    hemiIntensity: 0.16,
    winDirColor: '#6B93C8',
    winDirIntensity: 0.28,
    lampPointIntensity: 1.38,
    lampBulbEmissive: 3.2,
  },
  morning_glow: {
    bgHex: '#241D17',
    fogDensity: 0.012,
    lightMapIntensity: 1.25,
    envIntensity: 0.65,
    hemiSky: '#FFE5B8',
    hemiGround: '#4A3828',
    hemiIntensity: 0.72,
    winDirColor: '#FFD699',
    winDirIntensity: 1.35,
    lampPointIntensity: 0.65,
    lampBulbEmissive: 1.4,
  },
  sunny_afternoon: {
    bgHex: '#2B251F',
    fogDensity: 0.008,
    lightMapIntensity: 0.65,
    envIntensity: 0.85,
    hemiSky: '#E6F2FF',
    hemiGround: '#6B5440',
    hemiIntensity: 1.20,
    winDirColor: '#FFF8E8',
    winDirIntensity: 1.85,
    lampPointIntensity: 0.0,
    lampBulbEmissive: 0.08,
  },
  sunset_blush: {
    bgHex: '#221614',
    fogDensity: 0.015,
    lightMapIntensity: 1.65,
    envIntensity: 0.52,
    hemiSky: '#FF9E7D',
    hemiGround: '#38241C',
    hemiIntensity: 0.55,
    winDirColor: '#FF7E5F',
    winDirIntensity: 1.25,
    lampPointIntensity: 1.10,
    lampBulbEmissive: 3.2,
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

function createWarmRoomEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const roomBoxGeo = new THREE.BoxGeometry(10, 8, 10);
  const roomBoxMat = new THREE.MeshBasicMaterial({
    color: '#35281E',
    side: THREE.BackSide,
  });
  const roomBox = new THREE.Mesh(roomBoxGeo, roomBoxMat);
  envScene.add(roomBox);

  const panels: {
    pos: [number, number, number];
    rot: [number, number, number];
    size: [number, number];
    color: string;
  }[] = [
    { pos: [0.2, 1.3, -3.6], rot: [0, 0, 0], size: [2.2, 1.6], color: '#FFE0B5' }, // Desk lamp bounce
    { pos: [3.6, 1.8, -0.4], rot: [0, -Math.PI / 2, 0], size: [1.6, 1.4], color: '#FFD8A6' }, // Bedside sconce
    { pos: [3.6, 2.5, -1.2], rot: [0, -Math.PI / 2, 0], size: [1.4, 0.9], color: '#FFD096' }, // Door transom
    { pos: [-0.8, 1.8, -4.4], rot: [0, 0, 0], size: [2.6, 2.6], color: '#7090C4' }, // Cool night window
    { pos: [0.0, 3.6, 0.0], rot: [Math.PI / 2, 0, 0], size: [4.2, 3.8], color: '#9E744C' }, // Warm ceiling bounce
    { pos: [0.0, -3.6, 0.0], rot: [-Math.PI / 2, 0, 0], size: [4.2, 3.8], color: '#4A3422' }, // Walnut floor bounce
  ];

  const disposableGeos: THREE.BufferGeometry[] = [roomBoxGeo];
  const disposableMats: THREE.Material[] = [roomBoxMat];

  for (const p of panels) {
    const geo = new THREE.PlaneGeometry(p.size[0], p.size[1]);
    const mat = new THREE.MeshBasicMaterial({ color: p.color, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(...p.pos);
    mesh.rotation.set(...p.rot);
    envScene.add(mesh);
    disposableGeos.push(geo);
    disposableMats.push(mat);
  }

  const envRT = pmrem.fromScene(envScene, 0.04);
  for (const g of disposableGeos) g.dispose();
  for (const m of disposableMats) m.dispose();
  pmrem.dispose();
  return envRT.texture;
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

function drawSoftCloudCluster(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scaleX: number,
  scaleY: number,
  seed: number,
  topRgba: [number, number, number, number],
  shadowRgba: [number, number, number, number],
): void {
  const puffs = 14;
  // Pass 1: Soft shaded cloud base / underside
  for (let i = 0; i < puffs; i += 1) {
    const t = i / (puffs - 1) - 0.5;
    const hash = Math.sin(seed * 19.31 + i * 7.13) * 0.5;
    const px = cx + t * scaleX * 1.65 + hash * scaleX * 0.22;
    const py = cy + scaleY * (0.18 + Math.abs(t) * 0.18) + Math.cos(seed + i * 3.7) * scaleY * 0.1;
    const rx = scaleX * (0.28 + (1 - Math.abs(t) * 1.35) * 0.22);
    const ry = scaleY * (0.42 + (1 - Math.abs(t) * 1.2) * 0.24);
    const r = Math.max(8, (rx + ry) * 0.55);
    const [sr, sg, sb, sa] = shadowRgba;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(rx / r, ry / r);
    const g = ctx.createRadialGradient(0, 0, r * 0.08, 0, 0, r);
    g.addColorStop(0, `rgba(${sr}, ${sg}, ${sb}, ${sa})`);
    g.addColorStop(0.6, `rgba(${sr}, ${sg}, ${sb}, ${(sa * 0.45).toFixed(3)})`);
    g.addColorStop(1, `rgba(${sr}, ${sg}, ${sb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Pass 2: Sunlit volumetric upper billows
  for (let i = 0; i < puffs; i += 1) {
    const t = i / (puffs - 1) - 0.5;
    const dome = Math.cos(t * Math.PI * 0.92);
    const jitterX = Math.sin(seed * 11.7 + i * 5.9) * scaleX * 0.16;
    const jitterY = Math.cos(seed * 13.1 + i * 4.3) * scaleY * 0.14;
    const px = cx + t * scaleX * 1.55 + jitterX;
    const py = cy - dome * scaleY * 0.34 + jitterY;
    const rx = scaleX * (0.24 + dome * 0.24);
    const ry = scaleY * (0.36 + dome * 0.30);
    const r = Math.max(8, (rx + ry) * 0.55);
    const [tr, tg, tb, ta] = topRgba;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(rx / r, ry / r);
    const g = ctx.createRadialGradient(-r * 0.12, -r * 0.18, r * 0.05, 0, 0, r);
    g.addColorStop(0, `rgba(${tr}, ${tg}, ${tb}, ${ta})`);
    g.addColorStop(0.55, `rgba(${tr}, ${tg}, ${tb}, ${(ta * 0.52).toFixed(3)})`);
    g.addColorStop(1, `rgba(${tr}, ${tg}, ${tb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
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
    grad.addColorStop(0.0, '#5678A4');
    grad.addColorStop(0.38, '#9598B2');
    grad.addColorStop(0.66, '#E2B494');
    grad.addColorStop(0.86, '#F7D4A8');
    grad.addColorStop(1.0, '#FDE5BF');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle high dawn cirrus wisps
    drawSoftCloudCluster(ctx, w * 0.34, h * 0.30, 120, 22, 1.4, [255, 240, 222, 0.32], [202, 166, 152, 0.18]);
    drawSoftCloudCluster(ctx, w * 0.68, h * 0.26, 135, 24, 3.1, [255, 238, 214, 0.28], [194, 158, 148, 0.16]);

    // Realistically small rising morning sun with layered atmospheric scatter
    const sunX = w * 0.44;
    const sunY = h * 0.42;
    const outerGlow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 110);
    outerGlow.addColorStop(0.0, 'rgba(255, 228, 178, 0.28)');
    outerGlow.addColorStop(0.45, 'rgba(255, 210, 150, 0.14)');
    outerGlow.addColorStop(1.0, 'rgba(255, 200, 138, 0.0)');
    ctx.fillStyle = outerGlow;
    ctx.fillRect(0, 0, w, h);

    const corona = ctx.createRadialGradient(sunX, sunY, 6, sunX, sunY, 46);
    corona.addColorStop(0.0, 'rgba(255, 250, 232, 0.78)');
    corona.addColorStop(0.45, 'rgba(255, 234, 188, 0.36)');
    corona.addColorStop(1.0, 'rgba(255, 216, 158, 0.0)');
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 46, 0, Math.PI * 2);
    ctx.fill();

    const sunDisc = ctx.createRadialGradient(sunX, sunY, 2, sunX, sunY, 15);
    sunDisc.addColorStop(0.0, 'rgba(255, 253, 245, 0.98)');
    sunDisc.addColorStop(0.75, 'rgba(255, 245, 216, 0.90)');
    sunDisc.addColorStop(1.0, 'rgba(255, 232, 186, 0.0)');
    ctx.fillStyle = sunDisc;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 15, 0, Math.PI * 2);
    ctx.fill();

    // Soft warm horizon mist (no buildings)
    const mist = ctx.createLinearGradient(0, h * 0.74, 0, h);
    mist.addColorStop(0.0, 'rgba(253, 226, 188, 0.0)');
    mist.addColorStop(1.0, 'rgba(255, 236, 206, 0.42)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, h * 0.74, w, h * 0.26);
  } else if (mood === 'sunny_afternoon') {
    grad.addColorStop(0.0, '#2B6BB5');
    grad.addColorStop(0.42, '#5696DC');
    grad.addColorStop(0.76, '#A9D4F5');
    grad.addColorStop(1.0, '#DFF0FC');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // High translucent cirrus wisps
    const highClouds: [number, number, number, number, number, number][] = [
      [0.20, 0.20, 145, 22, 2.2, 1.1],
      [0.62, 0.17, 165, 24, 3.0, 2.7],
      [0.92, 0.24, 130, 20, 2.5, 4.3],
    ];
    for (const [bx, by, sx, sy, spd, seed] of highClouds) {
      const cx = ((bx * w + elapsed * spd) % (w + sx * 2.4)) - sx * 1.2;
      drawSoftCloudCluster(ctx, cx, by * h, sx, sy, seed, [255, 255, 255, 0.34], [190, 216, 242, 0.16]);
    }

    // Mid-altitude sculpted volumetric cumulus clouds
    const cumulusSpecs: [number, number, number, number, number, number][] = [
      [0.18, 0.44, 128, 46, 5.2, 5.1],
      [0.46, 0.36, 152, 54, 4.4, 8.4],
      [0.74, 0.48, 138, 48, 5.8, 11.9],
      [0.95, 0.40, 118, 42, 4.8, 14.2],
    ];
    for (const [bx, by, sx, sy, spd, seed] of cumulusSpecs) {
      const cx = ((bx * w + elapsed * spd) % (w + sx * 2.6)) - sx * 1.3;
      drawSoftCloudCluster(ctx, cx, by * h, sx, sy, seed, [248, 250, 255, 0.72], [142, 176, 212, 0.44]);
    }

    // Soft sunlit airy horizon haze
    const haze = ctx.createLinearGradient(0, h * 0.78, 0, h);
    haze.addColorStop(0.0, 'rgba(232, 245, 255, 0.0)');
    haze.addColorStop(1.0, 'rgba(244, 250, 255, 0.50)');
    ctx.fillStyle = haze;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);
  } else if (mood === 'sunset_blush') {
    grad.addColorStop(0.0, '#211B38');
    grad.addColorStop(0.36, '#643652');
    grad.addColorStop(0.66, '#C8634E');
    grad.addColorStop(0.88, '#EC9764');
    grad.addColorStop(1.0, '#F9C082');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Backlit sunset stratocumulus bands (plum tops, glowing amber-coral undersides)
    const sunsetClouds: [number, number, number, number, number, number][] = [
      [0.24, 0.34, 150, 34, 2.4, 6.2],
      [0.54, 0.44, 175, 38, 2.8, 9.7],
      [0.82, 0.38, 145, 32, 2.2, 13.5],
    ];
    for (const [bx, by, sx, sy, spd, seed] of sunsetClouds) {
      const cx = ((bx * w + elapsed * spd) % (w + sx * 2.4)) - sx * 1.2;
      drawSoftCloudCluster(ctx, cx, by * h, sx, sy, seed, [92, 54, 78, 0.56], [248, 154, 96, 0.48]);
    }

    // Soft glowing horizon mist
    const glow = ctx.createLinearGradient(0, h * 0.72, 0, h);
    glow.addColorStop(0.0, 'rgba(249, 178, 114, 0.0)');
    glow.addColorStop(1.0, 'rgba(255, 204, 138, 0.36)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
  } else {
    // rainy_night: moody overcast sky + multi-layer tapered rain streaks + subtle glass beads
    grad.addColorStop(0.0, '#070C15');
    grad.addColorStop(0.45, '#0F1A2C');
    grad.addColorStop(0.82, '#172538');
    grad.addColorStop(1.0, '#1F2F42');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Drifting dark overcast storm clouds
    for (let i = 0; i < 4; i += 1) {
      const cx = ((i * 290 + elapsed * (4.5 + i)) % (w + 320)) - 160;
      const cy = h * (0.22 + (i % 2) * 0.18);
      drawSoftCloudCluster(ctx, cx, cy, 170, 48, 20 + i * 3.7, [26, 40, 62, 0.42], [8, 14, 24, 0.48]);
    }

    // Subtle out-of-focus warm/cool distant rain-mist bokeh near lower horizon (no buildings)
    const bokehSpots: [number, number, number, string][] = [
      [0.24, 0.84, 24, 'rgba(255, 198, 128, 0.10)'],
      [0.42, 0.88, 30, 'rgba(176, 206, 244, 0.08)'],
      [0.58, 0.82, 22, 'rgba(255, 204, 136, 0.11)'],
      [0.74, 0.87, 28, 'rgba(180, 212, 248, 0.08)'],
    ];
    for (const [bx, by, br, col] of bokehSpots) {
      const bg = ctx.createRadialGradient(bx * w, by * h, 1, bx * w, by * h, br);
      bg.addColorStop(0.0, col);
      bg.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bx * w, by * h, br, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layer 1: Far delicate mist rain (falling downward with gentle wind angle)
    ctx.lineCap = 'round';
    for (let i = 0; i < 68; i += 1) {
      const speedY = 260 + (i % 7) * 28;
      const lenY = 26 + (i % 5) * 6;
      const dx = -lenY * 0.15;
      const rx = ((i * 89.3 + elapsed * -38) % (w + 80) + (w + 80)) % (w + 80) - 40;
      const ry = ((i * 113.7 + elapsed * speedY) % (h + 90)) - 45;
      const rg = ctx.createLinearGradient(rx, ry, rx + dx, ry + lenY);
      rg.addColorStop(0.0, 'rgba(182, 208, 240, 0.0)');
      rg.addColorStop(0.55, 'rgba(188, 214, 246, 0.22)');
      rg.addColorStop(1.0, 'rgba(205, 226, 252, 0.04)');
      ctx.strokeStyle = rg;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + dx, ry + lenY);
      ctx.stroke();
    }

    // Layer 2: Nearer wind-blown tapered rain streaks
    for (let i = 0; i < 46; i += 1) {
      const speedY = 440 + (i % 6) * 45;
      const lenY = 42 + (i % 5) * 10;
      const dx = -lenY * 0.16;
      const rx = ((i * 131.1 + elapsed * -64) % (w + 100) + (w + 100)) % (w + 100) - 50;
      const ry = ((i * 157.3 + elapsed * speedY) % (h + 120)) - 60;
      const rg = ctx.createLinearGradient(rx, ry, rx + dx, ry + lenY);
      rg.addColorStop(0.0, 'rgba(200, 224, 252, 0.0)');
      rg.addColorStop(0.75, 'rgba(212, 232, 255, 0.44)');
      rg.addColorStop(1.0, 'rgba(232, 244, 255, 0.10)');
      ctx.strokeStyle = rg;
      ctx.lineWidth = 1.35;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + dx, ry + lenY);
      ctx.stroke();
    }

    // Layer 3: Slow sliding translucent raindrop beads
    for (let i = 0; i < 22; i += 1) {
      const dx = ((i * 173.9) % (w - 80)) + 40;
      const dy = ((i * 97.1 + elapsed * (18 + (i % 4) * 7)) % (h + 30)) - 15;
      const r = 1.8 + (i % 3) * 0.7;
      ctx.fillStyle = 'rgba(214, 232, 252, 0.24)';
      ctx.beginPath();
      ctx.ellipse(dx, dy, r * 0.75, r * 1.4, 0, 0, Math.PI * 2);
      ctx.fill();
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
  onInitGlbRead,
  onReadGlbChunk,
}: RoomScene3DDomProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webgl2Supported] = useState<boolean>(() => {
    if (typeof document === 'undefined') return true;
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadSeq, setReloadSeq] = useState(0);

  const moodRef = useRef<ResolvedRoomScene>(sceneMood);
  const stationRef = useRef<RoomStationId>(activeStation);
  const activeRef = useRef<boolean>(active);
  const partnerRef = useRef<boolean>(partnerInRoom);
  const printsRef = useRef<WallPrintItem[]>(prints);
  const onStationChangeRef = useRef(onStationChange);
  const onPropActionRef = useRef(onPropAction);
  const onInitGlbReadRef = useRef(onInitGlbRead);
  const onReadGlbChunkRef = useRef(onReadGlbChunk);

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
    onInitGlbReadRef.current = onInitGlbRead;
    onReadGlbChunkRef.current = onReadGlbChunk;
  }, [onStationChange, onPropAction, onInitGlbRead, onReadGlbChunk]);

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
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = false; // 90%+ soft shadows come from our dual 2048x2048 Cycles Lightmaps!

    const warmEnvTex = createWarmRoomEnvironment(renderer);
    scene.environment = warmEnvTex;
    scene.environmentIntensity = MOOD_PRESETS[moodRef.current]?.envIntensity ?? 0.38;

    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let composerRT: THREE.WebGLRenderTarget | null = null;
    try {
      const pr = renderer.getPixelRatio();
      const supportsHalfFloat =
        renderer.extensions.has('EXT_color_buffer_float') ||
        renderer.extensions.has('EXT_color_buffer_half_float');
      composerRT = new THREE.WebGLRenderTarget(
        Math.max(1, Math.floor(width * pr)),
        Math.max(1, Math.floor(height * pr)),
        {
          type: supportsHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        },
      );
      composer = new EffectComposer(renderer, composerRT);
      composer.setPixelRatio(pr);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.22, 0.50, 0.88);
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    } catch (err) {
      console.warn('[RoomScene3DDom] Postprocessing disabled, falling back to direct render:', err);
      composer?.dispose();
      composerRT?.dispose();
      composer = null;
      bloomPass = null;
      composerRT = null;
    }

    container.innerHTML = '';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.filter = 'saturate(1.16) contrast(1.06)';
    container.appendChild(renderer.domElement);

    // Lightweight dynamic rig: Sculpted Chiaroscuro Hemisphere + Window Directional + Rich Warm Amber PointLights
    const hemiLight = new THREE.HemisphereLight('#FFD298', '#5A3B22', 0.15);
    scene.add(hemiLight);

    const winDirLight = new THREE.DirectionalLight('#8CA8D8', 0.14);
    winDirLight.position.set(-0.35, 2.35, -3.2);
    scene.add(winDirLight);

    const lampPointLight = new THREE.PointLight('#FFB866', 1.38, 3.8, 1.75);
    lampPointLight.position.set(0.03, 1.01, -1.64);
    scene.add(lampPointLight);

    const candlePointLight = new THREE.PointLight('#FFA64A', 1.08, 3.0, 1.75);
    candlePointLight.position.set(-0.48, 0.72, 0.72);
    scene.add(candlePointLight);

    const sconcePointLight = new THREE.PointLight('#FFAE54', 1.65, 3.8, 1.75);
    sconcePointLight.position.set(1.52, 1.48, 0.72);
    scene.add(sconcePointLight);

    const bookshelfPointLight = new THREE.PointLight('#FFB45E', 1.22, 3.2, 1.75);
    bookshelfPointLight.position.set(1.18, 1.42, -1.05);
    scene.add(bookshelfPointLight);

    const nightlightPointLight = new THREE.PointLight('#FFA248', 1.02, 3.0, 1.75);
    nightlightPointLight.position.set(-1.62, 1.48, -0.22);
    scene.add(nightlightPointLight);

    const haloTex = createHaloTexture();
    const lampHaloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      opacity: 0.28,
    });
    const lampHaloSprite = new THREE.Sprite(lampHaloMat);
    lampHaloSprite.position.copy(lampPointLight.position);
    lampHaloSprite.scale.set(0.32, 0.32, 1);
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

    // Subtle warm dust motes drifting gently in the desk lamp beam (Three.js Journey atmospheric depth)
    const dustCount = 38;
    const dustPos = new Float32Array(dustCount * 3);
    const dustSeed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i += 1) {
      dustPos[i * 3] = -0.35 + (Math.sin(i * 12.9898) * 0.5) * 2.2;
      dustPos[i * 3 + 1] = 0.85 + ((i * 0.618033) % 1) * 1.45;
      dustPos[i * 3 + 2] = -1.65 + (Math.cos(i * 78.233) * 0.5) * 2.2;
      dustSeed[i] = i * 1.37;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({
      map: haloTex,
      color: '#FFE0A8',
      size: 0.022,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dustPoints = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPoints);

    // Dynamic weather sky canvas for non-warm_lamp diurnal scenes (1024x512, flipY=false to match glTF arc UVs)
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 1024;
    skyCanvas.height = 512;
    const skyCtx = skyCanvas.getContext('2d');
    const dynamicSkyTex = new THREE.CanvasTexture(skyCanvas);
    dynamicSkyTex.flipY = false;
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
    let lampShadeMat: THREE.MeshPhysicalMaterial | null = null;
    let candleFlameNode: THREE.Object3D | null = null;
    let nightSkyMat: THREE.MeshStandardMaterial | null = null;
    let bakedNightSkyTex: THREE.Texture | null = null;
    let treeCanopyArcNode: THREE.Object3D | null = null;
    let treeCanopyBaseRotY = 0;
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
      const isDaytime = mood === 'sunny_afternoon';
      candlePointLight.intensity = isDaytime ? 0.12 : 1.08;
      sconcePointLight.intensity = isDaytime ? 0.22 : 1.65;
      bookshelfPointLight.intensity = isDaytime ? 0.26 : 1.22;
      nightlightPointLight.intensity = isDaytime ? 0.16 : 1.02;
      scene.environmentIntensity = p.envIntensity;
      lampHaloMat.opacity = isDaytime ? 0.0 : 0.24;

      for (const mat of lightmappedMats) {
        mat.lightMapIntensity = p.lightMapIntensity;
      }
      if (lampBulbMat) {
        lampBulbMat.emissiveIntensity = p.lampBulbEmissive;
      }
      if (lampShadeMat) {
        lampShadeMat.emissiveIntensity = isDaytime ? 0.0 : 0.95;
      }
      if (nightSkyMat) {
        if (mood === 'warm_lamp' && bakedNightSkyTex) {
          nightSkyMat.map = bakedNightSkyTex;
          nightSkyMat.emissiveMap = bakedNightSkyTex;
          nightSkyMat.emissiveIntensity = 1.35;
        } else {
          if (skyCtx) paintWeatherSky(skyCtx, mood, 0);
          dynamicSkyTex.needsUpdate = true;
          nightSkyMat.map = dynamicSkyTex;
          nightSkyMat.emissiveMap = dynamicSkyTex;
          nightSkyMat.emissiveIntensity =
            mood === 'sunny_afternoon' ? 0.78 : mood === 'morning_glow' ? 0.92 : 1.25;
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

    // Load Baked Mobile GLB via native chunk bridge on file:// or fetch on HTTP(S)
    const loader = new GLTFLoader();
    const handleGltfLoaded = (gltf: { scene: THREE.Group }) => {
      if (disposed) return;
      setLoadError(null);
      const root = gltf.scene;
      const seenMats = new Set<THREE.Material>();

      root.traverse((obj) => {
        if (obj.name === 'Hero_AI01_SleepingCat') {
          catNode = obj;
          catBaseScaleY = obj.scale.y;
        } else if (obj.name === 'Socket_Lamp_Bulb') {
          const worldPos = new THREE.Vector3();
          obj.getWorldPosition(worldPos);
          lampPointLight.position.set(worldPos.x, worldPos.y - 0.05, worldPos.z);
          lampHaloSprite.position.set(worldPos.x, worldPos.y - 0.07, worldPos.z);
        } else if (obj.name === 'LIB03_InnerCandleFlame') {
          candleFlameNode = obj;
        } else if (obj.name.startsWith('Socket_Wall_Clip_')) {
          polaroidPivots.push(obj);
        } else if (obj.name === 'Outside_TreeCanopyArc') {
          treeCanopyArcNode = obj;
          treeCanopyBaseRotY = obj.rotation.y;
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
          const upgradedMats = mats.map((rawMat) => {
            if (!rawMat) return rawMat;
            const std = rawMat as THREE.MeshStandardMaterial;

            if (std.name === 'Mat_LampAmberDome') {
              lampShadeMat = new THREE.MeshPhysicalMaterial({
                name: std.name,
                color: new THREE.Color('#D98632'),
                roughness: 0.18,
                metalness: 0.0,
                clearcoat: 1.0,
                clearcoatRoughness: 0.12,
                envMapIntensity: 1.15,
                emissive: new THREE.Color('#FF9638'),
                emissiveIntensity: 0.95,
                transparent: true,
                opacity: 0.62,
                depthWrite: false,
                side: THREE.DoubleSide,
              });
              return lampShadeMat;
            }

            if (
              std.name === 'Mat_AmberJarGlass' ||
              std.name === 'Mat_DarkroomAmberBottle'
            ) {
              const isJar = std.name === 'Mat_AmberJarGlass';
              return new THREE.MeshPhysicalMaterial({
                name: std.name,
                color: isJar
                  ? new THREE.Color('#DF7E12')
                  : new THREE.Color('#4E1A04'),
                roughness: isJar ? 0.08 : 0.06,
                metalness: 0.0,
                clearcoat: 1.0,
                clearcoatRoughness: 0.05,
                envMapIntensity: 1.95,
                emissive: isJar
                  ? new THREE.Color('#FF7A10')
                  : new THREE.Color('#5A1C03'),
                emissiveIntensity: isJar ? 0.18 : 0.025,
                transparent: true,
                opacity: isJar ? 0.44 : 0.84,
                depthWrite: false,
              });
            }

            if (std.name === 'Mat_WindowArchGlass' || std.name === 'alarm_clock_01_Glass') {
              return new THREE.MeshPhysicalMaterial({
                name: std.name,
                color: new THREE.Color('#DCE8FA'),
                roughness: 0.05,
                metalness: 0.0,
                clearcoat: 1.0,
                clearcoatRoughness: 0.04,
                envMapIntensity: 1.35,
                transparent: true,
                opacity: std.name === 'Mat_WindowArchGlass' ? 0.10 : 0.12,
                depthWrite: false,
              });
            }

            if (std.name === 'Mat_CeramicMug') {
              return new THREE.MeshPhysicalMaterial({
                name: std.name,
                color: new THREE.Color('#7A6652'),
                roughness: 0.28,
                metalness: 0.0,
                clearcoat: 0.65,
                clearcoatRoughness: 0.22,
                envMapIntensity: 1.35,
              });
            }

            if (!seenMats.has(rawMat)) {
              seenMats.add(rawMat);
              const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
              for (const t of [std.map, std.normalMap, std.roughnessMap, std.emissiveMap, std.aoMap]) {
                if (t) {
                  t.anisotropy = maxAniso;
                }
              }
              if (std.name === 'Mat_BulbCore') {
                std.emissive = new THREE.Color('#FFD08A');
                lampBulbMat = std;
              } else if (std.name === 'Mat_NightSkyTex') {
                nightSkyMat = std;
                bakedNightSkyTex = std.map;
              } else if (std.name === 'Mat_WindowTreeCanopyArc') {
                std.transparent = true;
                std.depthWrite = false;
                std.side = THREE.DoubleSide;
                std.needsUpdate = true;
              } else if (std.name === 'Mat_CatContactDecal') {
                std.transparent = true;
                std.depthWrite = false;
                std.polygonOffset = true;
                std.polygonOffsetFactor = -1;
                std.needsUpdate = true;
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
            return rawMat;
          });
          mesh.material = Array.isArray(mesh.material) ? upgradedMats : upgradedMats[0];
        }
      });

      scene.add(root);
      applyMoodToRig(moodRef.current);
      syncPrintsToMeshes(printsRef.current);
    };

    void loadRoomGlbBuffer({
      resolvedUrl: resolveGlbUrl(),
      pageHref: window.location.href,
      initNativeGlbRead: (uri) => {
        if (!onInitGlbReadRef.current) {
          return Promise.reject(new Error('Native GLB reader unavailable'));
        }
        return onInitGlbReadRef.current(uri);
      },
      readNativeGlbChunk: (offset, length) => {
        if (!onReadGlbChunkRef.current) {
          return Promise.reject(new Error('Native GLB chunk reader unavailable'));
        }
        return onReadGlbChunkRef.current(offset, length);
      },
    })
      .then((arrayBuffer) => {
        if (disposed) return;
        loader.parse(
          arrayBuffer,
          '',
          handleGltfLoaded,
          (err) => {
            if (!disposed) {
              console.error('[RoomScene3DDom] GLTFLoader.parse failed:', err);
              setLoadError('房间模型解析失败，请轻触重试');
            }
          },
        );
      })
      .catch((err) => {
        if (!disposed) {
          console.error('[RoomScene3DDom] loadRoomGlbBuffer failed:', err);
          setLoadError('房间模型加载失败，请轻触重试');
        }
      });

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
      composer?.setSize(nw, nh);
      bloomPass?.resolution.set(nw, nh);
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

      // 4b. Exterior tree canopy arc gentle breeze sway & warm floating dust motes
      if (treeCanopyArcNode) {
        treeCanopyArcNode.rotation.y = treeCanopyBaseRotY + Math.sin(elapsed * 0.55) * 0.004;
      }
      const dAttr = dustGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < dustCount; i += 1) {
        const seed = dustSeed[i];
        dAttr.setY(i, 0.85 + (((seed * 0.13 + elapsed * 0.018) % 1) * 1.45));
      }
      dAttr.needsUpdate = true;

      // 5. Warm Lamp Resonance ripple & co-presence twin-glow breath
      if (resonanceBoost > 0.001) {
        resonanceBoost = Math.max(0, resonanceBoost - dt * 1.15);
      }
      const preset = MOOD_PRESETS[moodRef.current];
      if (preset.lampPointIntensity > 0) {
        const coPresenceBreath = partnerRef.current ? 0.14 + Math.sin(elapsed * 2.6) * 0.08 : 0;
        const pulseScale = 1.0 + Math.sin(elapsed * 2.1) * 0.03 + resonanceBoost * 0.45 + coPresenceBreath;
        lampHaloSprite.scale.set(0.32 * pulseScale, 0.32 * pulseScale, 1);
        lampPointLight.intensity = preset.lampPointIntensity * (1.0 + resonanceBoost * 0.65 + coPresenceBreath * 0.5);
      }

      // 6. Animate weather sky canvas at ~25fps when in rainy / cloudy / sunset scenes
      if (
        moodRef.current === 'rainy_night' ||
        moodRef.current === 'sunny_afternoon' ||
        moodRef.current === 'sunset_blush'
      ) {
        skyTimer += dt;
        if (skyTimer >= 0.04 && skyCtx) {
          skyTimer = 0;
          paintWeatherSky(skyCtx, moodRef.current, elapsed);
          dynamicSkyTex.needsUpdate = true;
        }
      }

      if (composer) {
        try {
          composer.render();
        } catch (err) {
          console.warn('[RoomScene3DDom] Composer render failed, falling back:', err);
          composer.dispose();
          composerRT?.dispose();
          composer = null;
          bloomPass = null;
          composerRT = null;
          renderer.render(scene, camera);
        }
      } else {
        renderer.render(scene, camera);
      }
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
      dustGeo.dispose();
      dustMat.dispose();
      dynamicSkyTex.dispose();
      warmEnvTex.dispose();
      composer?.dispose();
      composerRT?.dispose();
      renderer.dispose();
    };
  }, [webgl2Supported, reloadSeq]);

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
      {webgl2Supported && loadError ? (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            pointerEvents: 'none',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setLoadError(null);
              setReloadSeq((n) => n + 1);
            }}
            style={{
              pointerEvents: 'auto',
              padding: '10px 18px',
              borderRadius: 20,
              border: '1px solid rgba(221, 161, 94, 0.5)',
              backgroundColor: 'rgba(22, 18, 15, 0.88)',
              color: '#F4D5A6',
              fontSize: 13,
              cursor: 'pointer',
            }}
          >
            {loadError}
          </button>
        </div>
      ) : null}
    </div>
  );
}
