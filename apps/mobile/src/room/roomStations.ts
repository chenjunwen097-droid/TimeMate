export type RoomStationId =
  | 'center'
  | 'desk'
  | 'bookshelf'
  | 'photowall'
  | 'sofa'
  | 'bed'
  | 'door';

export type RoomPropActionId =
  | 'warm_lamp'
  | 'film_canister'
  | 'photo_wall'
  | 'diary_notebook'
  | 'mamai_shelf'
  | 'window_atmosphere'
  | 'entry_door';

export interface RoomStationSpec {
  id: RoomStationId;
  label: string;
  hint: string;
  /** Three.js Y-up coordinates (x = East, y = Up, z = South = -y_blender) */
  position: [number, number, number];
  lookAt: [number, number, number];
  /** Portrait-first vertical FOV in degrees (52° natural ~27mm full-frame vertical perspective) */
  fov: number;
  /** null = full 360° damped look-around at room center; bounded ±degrees at focus stations */
  yawLimitDeg: number | null;
  pitchMinDeg: number;
  pitchMaxDeg: number;
}

export const ROOM_STATION_ORDER: RoomStationId[] = [
  'center',
  'desk',
  'bookshelf',
  'photowall',
  'sofa',
  'bed',
  'door',
];

export const ROOM_STATIONS: Record<RoomStationId, RoomStationSpec> = {
  center: {
    id: 'center',
    label: '全屋环视',
    hint: '单指左右拖动 360° 环视整间屋子 · 轻触器物平滑走近',
    position: [0.0, 1.48, 0.42],
    lookAt: [-0.15, 1.24, -1.65],
    fov: 52,
    yawLimitDeg: null,
    pitchMinDeg: -20,
    pitchMaxDeg: 20,
  },
  desk: {
    id: 'desk',
    label: '窗前书桌',
    hint: '轻触暖灯传递共鸣 · 轻触胶片暗盒显影冲印 · 轻触日记书写',
    position: [-0.92, 1.40, -0.48],
    lookAt: [-0.08, 1.18, -1.72],
    fov: 52,
    yawLimitDeg: 32,
    pitchMinDeg: -22,
    pitchMaxDeg: 18,
  },
  bookshelf: {
    id: 'bookshelf',
    label: '胡桃木书架',
    hint: '轻触麦麦聊聊心事 · 轻触第 2 层皮质手账打开私密日记',
    position: [-0.72, 1.40, 0.42],
    lookAt: [1.24, 1.30, -1.86],
    fov: 52,
    yawLimitDeg: 28,
    pitchMinDeg: -20,
    pitchMaxDeg: 18,
  },
  photowall: {
    id: 'photowall',
    label: '晾片照片墙',
    hint: '轻触挂墙拍立得翻转看背面手记 · 轻触暗房台打开胶片冲印',
    position: [-0.28, 1.44, 0.72],
    lookAt: [-2.12, 1.22, -0.22],
    fov: 52,
    yawLimitDeg: 32,
    pitchMinDeg: -18,
    pitchMaxDeg: 18,
  },
  sofa: {
    id: 'sofa',
    label: '沙发与小猫',
    hint: '橘白小猫在燕麦布艺沙发与针织毯上轻轻呼吸 · 茶几琥珀烛光静静守候',
    position: [0.96, 1.44, 1.18],
    lookAt: [-1.02, 0.72, 0.42],
    fov: 52,
    yawLimitDeg: 32,
    pitchMinDeg: -18,
    pitchMaxDeg: 18,
  },
  bed: {
    id: 'bed',
    label: '休憩床铺',
    hint: '温润胡桃木与燕麦炭灰拼色床铺 · 床头暖光壁灯柔和漫射',
    position: [-0.94, 1.44, -0.46],
    lookAt: [1.42, 1.06, 0.44],
    fov: 52,
    yawLimitDeg: 30,
    pitchMinDeg: -18,
    pitchMaxDeg: 18,
  },
  door: {
    id: 'door',
    label: '玄关房门',
    hint: '实木雕板门与暖光磨砂气窗 · 再次轻触房门可离开房间',
    position: [-0.12, 1.46, 0.36],
    lookAt: [2.26, 1.28, -0.92],
    fov: 52,
    yawLimitDeg: 28,
    pitchMinDeg: -18,
    pitchMaxDeg: 20,
  },
};

/**
 * Maps a named Blender/glTF object (or ancestor group) from `immersive-room.glb`
 * to its target camera station and optional interactive prop capability.
 */
export function resolveMeshInteraction(nodeNames: string[]): {
  station: RoomStationId;
  propAction?: RoomPropActionId;
  clipSlotIndex?: number;
} | null {
  for (const rawName of nodeNames) {
    const name = rawName.trim();
    if (name.startsWith('Hero_AI02_GooseneckLamp') || name.startsWith('Lamp_GlowingBulbCore')) {
      return { station: 'desk', propAction: 'warm_lamp' };
    }
    if (name.startsWith('Hero_AI05_FilmCanister')) {
      return { station: 'desk', propAction: 'film_canister' };
    }
    if (name.startsWith('Hero_AI06_OpenDiary') || name.startsWith('Diary_')) {
      return { station: 'desk', propAction: 'diary_notebook' };
    }
    if (name.startsWith('Shelf_DiaryBook')) {
      return { station: 'bookshelf', propAction: 'diary_notebook' };
    }
    if (name.startsWith('Hero_AI04_MaMai')) {
      return { station: 'bookshelf', propAction: 'mamai_shelf' };
    }
    if (
      name.startsWith('PolaroidPhoto_') ||
      name.startsWith('PolaroidCard_') ||
      name.startsWith('Socket_Wall_Clip_')
    ) {
      const m = /(\d+)$/.exec(name);
      const slotIdx = m ? Math.max(0, parseInt(m[1], 10) - 1) : undefined;
      return { station: 'photowall', propAction: 'photo_wall', clipSlotIndex: slotIdx };
    }
    if (
      name.startsWith('WinGlass') ||
      name.startsWith('Outside_NightBackdrop') ||
      name.startsWith('Outside_TreeCanopyArc') ||
      name.startsWith('WinFrame_') ||
      name.startsWith('WinMullion_') ||
      name.startsWith('Hero_AI03_VinylPlayer')
    ) {
      return { station: 'desk', propAction: 'window_atmosphere' };
    }
    if (name.startsWith('Door_') || name.startsWith('DoorFrame_') || name.startsWith('DoorMold_') || name.startsWith('DoorField_')) {
      return { station: 'door', propAction: 'entry_door' };
    }
    if (
      name.startsWith('LIB01_') ||
      name.startsWith('Hero_AI01_SleepingCat') ||
      name.startsWith('LIB03_')
    ) {
      return { station: 'sofa' };
    }
    if (name.startsWith('LIB02_AI_NeutralBed') || name.startsWith('Bedside_WallSconce') || name.startsWith('Nightstand_')) {
      return { station: 'bed' };
    }
    if (name.startsWith('LIB04_') || name.startsWith('Darkroom_') || name.startsWith('Deco_TwineGarlands')) {
      return { station: 'photowall', propAction: 'photo_wall' };
    }
    if (name.startsWith('Deco_BookshelfBooks') || name.startsWith('LIB05_') || name.startsWith('Bookshelf_')) {
      return { station: 'bookshelf' };
    }
    if (name.startsWith('Desk_')) {
      return { station: 'desk' };
    }
  }
  return null;
}

/** Rubber-band soft clamping so bounded yaw/pitch never hits a harsh invisible glass wall */
export function softClampAngle(offsetRad: number, minRad: number, maxRad: number): number {
  if (offsetRad < minRad) {
    const excess = minRad - offsetRad;
    return minRad - Math.tanh(excess * 3.2) * 0.08;
  }
  if (offsetRad > maxRad) {
    const excess = offsetRad - maxRad;
    return maxRad + Math.tanh(excess * 3.2) * 0.08;
  }
  return offsetRad;
}
