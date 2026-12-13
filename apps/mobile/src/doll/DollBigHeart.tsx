/**
 * 玩偶灯语大爱心（doll-light-v5 票04）。
 *
 * 规格修正口径（覆盖说明书各态 L/周期在 App 预览的差异，固件仍按
 * 说明书）：统一呼吸周期 4s、统一下限 0.15、亮度只由滑条控制；
 * 大爱心与 8 灯点、首页胶囊共用同一呼吸时钟——本组件不自建时钟，
 * breath/missProgress/brightness 都是页面传进来的同一 shared value。
 * 例外：守夜全黑无光只留渐变轮廓；想念双脉是事件波形，呼吸
 * 打底加双脉叠加（Williams 拍板，仅 App 预览，固件协议不变：
 * 同步呼吸时钟继续推进不重置，0.9s 双脉叠在压缩呼吸之上、保持
 * 至 6s、6–8s 振幅展开融回原状态共 8s 整）；待配对参与同步呼吸。
 *
 * 形态（光晕修复批方案 A）：心体是预烘焙 alpha 羽化资产
 * （assets/doll/heart-feathered.png，RGB 恒定白、alpha 距离场
 * 剖面：界内/外各 55 资产 px 窄羽化带 smoothstep 升至 0.96
 * 高平台——2026-12-11 清晰化，旧全程线性 max 0.54 糊成光团；
 * 同日晚收窄羽化带，旧宽外扩把顶部凹口填平看不出心形，
 * 现凹口轮廓深度约 78 资产 px、边缘跳变仍 ≤0.30）+ tintColor
 * 染状态色 + 双层呼吸
 * （外层放大低透明散光、内层亮核），无硬边、无白圈、无阴影暗晕
 * （旧 SVG 径向渐变 r=95% 在心形边界处仍约 0.5–0.7 不透明被
 * Path 一刀切断，像素跳变约 60/6px；清晰化后深色约 22/6px、浅色约 9/6px，Web 实测）。
 * 守夜轮廓/失联散点/入睡余烬保留现 SVG/View。范围映射只保留
 * 光晕尺寸差异（入睡心口余烬小簇、失联
 * 散点、其余全板大光晕），峰值亮度各态一致纯由滑条+统一呼吸
 * 决定（fixup 去掉范围弱光系数）。核心高不透明、少混白，深浅
 * 同表同色观感拉近（半透明叠底色是深浅差异来源）。轻拍传暖是
 * 呼吸氛围散光从爱心内部自然散出带拖尾：三层径向光晕错峰散出、
 * 外层衰减更慢形成拖尾；没有光环/光波圈，也没有膨胀动画。
 * 状态切换交叉淡入（颜色随两层不透明度插值）：常规 700ms、
 * 想念进 300ms、进余烬 2000ms、进守夜 400ms；想念出不叠加
 * 交叉淡出（6–8s 融回已在事件波形内，总时长 8s 整）。
 *
 * worklet 纪律：useAnimatedStyle 回调调用的每个函数都带 'worklet'
 * 标记（闪退教训，dollLightWorklet 守卫）。
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import Reanimated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import { useTheme } from '@/theme/ThemeContext';

import {
  DOLL_MISS_EVENT_DURATION_MS,
  DOLL_UNIFIED_BREATH_FLOOR,
  type DollPresenceState,
} from './protocol';

/** 轻拍散光总时长（ms）：错峰散出 + 拖尾衰减走完。 */
export const PAT_SCATTER_DURATION_MS = 2200;

/**
 * 散光三层（内→外）：尺寸递增、峰值递减、延迟递增。
 * 增益函数 patScatterLayerGainAt 内以同数值计算（worklet 不读
 * 对象数组常量），改这里必须同步改那边。
 */
export const PAT_SCATTER_LAYERS: readonly {
  delayMs: number;
  size: number;
  peakOpacity: number;
}[] = [
  { delayMs: 0, size: 176, peakOpacity: 0.5 },
  { delayMs: 300, size: 212, peakOpacity: 0.34 },
  { delayMs: 600, size: 248, peakOpacity: 0.22 },
];

/** 光晕范围：全板 / 心口余烬 / 散点弱光 / 全黑轮廓。 */
export type DollHeartRange = 'full' | 'ember' | 'scattered' | 'blackout';

export function dollHeartRangeFor(state: DollPresenceState): DollHeartRange {
  if (state === 'sleep') return 'ember';
  if (state === 'lost') return 'scattered';
  if (state === 'dnd') return 'blackout';
  return 'full';
}

/**
 * 状态切换交叉淡入时长（ms）：进守夜 400、进想念 300、想念出 0
 * （融回在波形内）、进余烬（入睡）2000、其余常规交叉淡入 700。
 */
export function dollHeartTransitionMs(
  from: DollPresenceState,
  to: DollPresenceState,
): number {
  if (to === 'dnd') return 400;
  if (to === 'miss') return 300;
  // 想念 6–8s 融回已在波形内，结束切回不再叠加淡出（总 8s 整）。
  if (from === 'miss') return 0;
  if (to === 'sleep') return 2000;
  return 700;
}

function clamp01(value: number): number {
  'worklet';
  return Math.max(0, Math.min(1, value));
}

/**
 * 统一呼吸增益：余弦^2.2 曲线带下限 0.15（breath01 是同一呼吸
 * 时钟的相位值），不呼吸到全黑（守夜除外）。灯点共用此函数，
 * 与大爱心同周期、同相位、同曲线。
 */
export function breathGainAt(breath01: number): number {
  'worklet';
  const t = clamp01(breath01);
  return (
    DOLL_UNIFIED_BREATH_FLOOR +
    (1 - DOLL_UNIFIED_BREATH_FLOOR) * Math.pow(t, 2.2)
  );
}

/**
 * 小熊式呼吸（2026-12-12 Williams 批准对比图）：心体基本不动
 * （缩放幅度 1.2%），呼吸主要由光晕半径胀缩向外扩散表达。
 */
export function dollHeartBodyScaleAt(gain: number): number {
  'worklet';
  return 0.995 + 0.012 * gain;
}

/** 光晕扩散缩放：随同一呼吸增益 0.92→1.12 胀缩。 */
export function dollHeartGlowScaleAt(gain: number): number {
  'worklet';
  return 0.92 + 0.2 * gain;
}

/**
 * 想念事件波形（说明书，总时长 8s 整）：0–300ms 第一次脉亮、
 * 300–550ms 回落、550–900ms 第二次脉亮、900ms–6s 常量保持
 * 0.45、6–8s 缓慢融回下限，8s 到点由调用方切回原状态且不再
 * 叠加交叉淡出。大爱心主显示与想念卡灯点共用。
 *
 * 不带 breath01 = 上述纯双脉波形（说明书/固件口径，不变）。
 * 带 breath01 = App 预览「呼吸打底加双脉叠加」（Williams 拍板）：
 * 全站同步呼吸时钟不重置、相位继续推进；呼吸增益先压缩打底
 * （保持段振幅 55%，脉间谷值最高约 0.62，保证任意呼吸相位下
 * 双峰 ≥0.91 仍可辨识为事件），双脉以 screen 方式叠加其上；
 * 6–8s 压缩逐步释放、振幅展开融回，事件起止增益都精确等于
 * 当时呼吸增益，切回原状态相位连续、无跳亮跳暗。
 */
export function missPulseGainAt(
  elapsedMs: number,
  breath01?: number,
): number {
  'worklet';
  let pulse = 0;
  if (elapsedMs > 0 && elapsedMs < 300) {
    pulse = Math.sin((elapsedMs / 300) * Math.PI);
  } else if (elapsedMs >= 550 && elapsedMs < 900) {
    pulse = Math.sin(((elapsedMs - 550) / 350) * Math.PI);
  }
  if (breath01 === undefined) {
    if (elapsedMs <= 0) return DOLL_UNIFIED_BREATH_FLOOR;
    if (elapsedMs >= DOLL_MISS_EVENT_DURATION_MS) {
      return DOLL_UNIFIED_BREATH_FLOOR;
    }
    let sustain = 0.45;
    if (elapsedMs > 6000) {
      const fade = (elapsedMs - 6000) / 2000;
      sustain = 0.45 + (DOLL_UNIFIED_BREATH_FLOOR - 0.45) * fade;
    }
    return Math.max(sustain, pulse);
  }
  const base = breathGainAt(breath01);
  if (elapsedMs <= 0 || elapsedMs >= DOLL_MISS_EVENT_DURATION_MS) {
    return base;
  }
  // 呼吸振幅压缩系数：进事件 300ms 内 1→0.55（与首脉同窗，
  // 起点增益等于呼吸增益不跳变），保持段恒 0.55，6–8s 融回
  // 0.55→1，终点精确回到全幅呼吸增益。
  let compression = 0.55;
  if (elapsedMs < 300) {
    compression = 1 + (0.55 - 1) * (elapsedMs / 300);
  } else if (elapsedMs > 6000) {
    compression = 0.55 + (1 - 0.55) * ((elapsedMs - 6000) / 2000);
  }
  const breathingBase =
    DOLL_UNIFIED_BREATH_FLOOR +
    (base - DOLL_UNIFIED_BREATH_FLOOR) * compression;
  // 双脉 screen 叠加：峰值推向近满亮，谷值只剩压缩呼吸打底。
  return 1 - (1 - breathingBase) * (1 - 0.9 * pulse);
}

/**
 * 大爱心增益：守夜恒 0（全黑）；想念走呼吸打底加双脉叠加
 * （missProgress01 < 0 表示事件未进行，静态预览）；其余（含
 * 待配对/失联/入睡）走统一呼吸，范围差异另由光晕范围表达。
 */
/** 轻拍亮度倍率：冲到 150% 再回落（Williams 定），progress<0 为 1。 */
export function patBrightnessBoostAt(patProgress01: number): number {
  'worklet';
  if (patProgress01 < 0 || patProgress01 >= 1) return 1;
  return 1 + 0.5 * Math.sin(patProgress01 * Math.PI);
}

export function dollHeartGainAt(
  state: DollPresenceState,
  breath01: number,
  missProgress01: number,
): number {
  'worklet';
  if (state === 'dnd') return 0;
  if (state === 'miss') {
    if (missProgress01 < 0) return 0.55;
    return missPulseGainAt(
      missProgress01 * DOLL_MISS_EVENT_DURATION_MS,
      breath01,
    );
  }
  if (state === 'sleep') {
    // 入睡余烬（2026-12-12：删心内三点）：同一呼吸时钟同相位，
    // 幅度压缩一半——更暗、起伏更缓，配合心体缩小表达余烬感。
    const gain = breathGainAt(breath01);
    return (
      DOLL_UNIFIED_BREATH_FLOOR + (gain - DOLL_UNIFIED_BREATH_FLOOR) * 0.5
    );
  }
  return breathGainAt(breath01);
}

/**
 * 轻拍散光单层增益（0–peakOpacity）：内层先散出、外层错峰跟上，
 * 峰后指数衰减且外层时间常数更大——拖尾留在外层。整体乘呼吸
 * 氛围调制（呼吸高位散光更亮），与统一呼吸时钟同相位。
 * elapsedMs < 0 或 ≥ 总时长恒 0。
 */
export function patScatterLayerGainAt(
  layerIndex: number,
  elapsedMs: number,
  breath01: number,
): number {
  'worklet';
  if (elapsedMs <= 0 || elapsedMs >= PAT_SCATTER_DURATION_MS) return 0;
  // 与 PAT_SCATTER_LAYERS 同数值（worklet 内不用对象数组常量）。
  let delayMs = 600;
  let peakOpacity = 0.22;
  let trailTauMs = 900;
  if (layerIndex === 0) {
    delayMs = 0;
    peakOpacity = 0.5;
    trailTauMs = 420;
  } else if (layerIndex === 1) {
    delayMs = 300;
    peakOpacity = 0.34;
    trailTauMs = 620;
  }
  const t = elapsedMs - delayMs;
  if (t <= 0) return 0;
  const riseT = clamp01(t / 520);
  const rise = 1 - (1 - riseT) * (1 - riseT) * (1 - riseT);
  const decay =
    t <= 520 ? 1 : Math.exp(-(t - 520) / trailTauMs);
  const breathingAmbience = 0.72 + 0.28 * breathGainAt(breath01);
  return peakOpacity * rise * decay * breathingAmbience;
}

/**
 * 范围→散光尺寸系数：余烬/散点只收窄光晕范围，峰值亮度不乘
 * 系数（各态一致，纯滑条+统一呼吸）。渲染期用，非 worklet。
 */
function rangeScatterSizeFor(state: DollPresenceState): number {
  if (state === 'sleep') return 0.55;
  if (state === 'lost') return 0.7;
  return 1;
}

const STAGE_SIZE = 248;
// 羽化资产的可见轮廓比几何边界内收，舞台内放大一档补偿（旧 192）。
const HEART_SIZE = 224;

const HEART_FEATHERED = require('../../assets/doll/heart-feathered.png');

/**
 * 小熊式心体资产（2026-12-12 Williams 看对比图批准）：核心近白
 * 带状态色 tint、状态色集中在边缘带、外层光晕溢出轮廓扩散，
 * 按状态色预烘焙五色（tintColor 丢光影，心体不用 tint）。
 * 外层散光仍用羽化资产 tint 状态色，呼吸为光晕胀缩扩散。
 */
const HEART_3D: Record<DollPresenceState, number> = {
  home: require('../../assets/doll/heart-3d-amber.png'),
  idle: require('../../assets/doll/heart-3d-amber.png'),
  sleep: require('../../assets/doll/heart-3d-amber.png'),
  out: require('../../assets/doll/heart-3d-mint.png'),
  presleep: require('../../assets/doll/heart-3d-blue.png'),
  miss: require('../../assets/doll/heart-3d-pink.png'),
  lost: require('../../assets/doll/heart-3d-grey.png'),
  dnd: require('../../assets/doll/heart-3d-grey.png'),
};

/**
 * 浅色模式心体：小熊式深浅同一套资产字节一致，差异只剩舞台
 * 底色与外层散光系数；保留两套文件为将来深色单独微调留口。
 */
const HEART_3D_LIGHT: Record<DollPresenceState, number> = {
  home: require('../../assets/doll/heart-3d-amber-light.png'),
  idle: require('../../assets/doll/heart-3d-amber-light.png'),
  sleep: require('../../assets/doll/heart-3d-amber-light.png'),
  out: require('../../assets/doll/heart-3d-mint-light.png'),
  presleep: require('../../assets/doll/heart-3d-blue-light.png'),
  miss: require('../../assets/doll/heart-3d-pink-light.png'),
  lost: require('../../assets/doll/heart-3d-grey-light.png'),
  dnd: require('../../assets/doll/heart-3d-grey-light.png'),
};

/** 饱满爱心路径（viewBox 200×200）：双瓣圆润、底部收尖不扎人。 */
const HEART_PATH =
  'M100 174 C58 141 27 113 27 74 C27 47 46 29 70 29 ' +
  'C86 29 97 38 100 50 C103 38 114 29 130 29 ' +
  'C154 29 173 47 173 74 C173 113 142 141 100 174 Z';

/** 失联散点位置（心体坐标系内的弱光点，静态排布、呼吸调制）。 */
const SCATTERED_DOTS: readonly { left: number; top: number; size: number }[] = [
  { left: 60, top: 66, size: 5 },
  { left: 92, top: 52, size: 4 },
  { left: 126, top: 64, size: 6 },
  { left: 148, top: 94, size: 4 },
  { left: 74, top: 104, size: 6 },
  { left: 108, top: 96, size: 5 },
  { left: 100, top: 134, size: 4 },
];

export interface DollBigHeartProps {
  /** 当前显示态（含想念事件态/守夜覆盖态）。 */
  state: DollPresenceState;
  /** 当前灯色（theme.dollLights[state]，说明书色相）。 */
  color: string;
  /** 全页共用呼吸时钟（与 8 灯点字面同一 shared value）。 */
  breath: SharedValue<number>;
  /** 想念事件进度 0–1，-1 表示未进行（与灯点同一 shared value）。 */
  missProgress: SharedValue<number>;
  /** 亮度 0.1–1，只由滑条控制（与灯点同一 shared value）。 */
  brightness: SharedValue<number>;
  /** 轻拍散光进度 0–1，-1 表示未进行。 */
  patProgress: SharedValue<number>;
  onPress?: () => void;
  accessibilityLabel?: string;
  /** 舞台边长（默认 248），小屏弹性压缩用。 */
  size?: number;
}

interface HeartFaceProps {
  state: DollPresenceState;
  color: string;
  /** 深浅心体本体一致（2026-12-12 晚定），仅散光系数分模式。 */
  isDark: boolean;
  breath: SharedValue<number>;
  missProgress: SharedValue<number>;
  brightness: SharedValue<number>;
  /** 交叉淡入进度 0–1：当前层取它、上一层取 1-它。 */
  transition: SharedValue<number>;
  isCurrent: boolean;
  patProgress: SharedValue<number>;
}

/**
 * 单层心面：预烘焙羽化资产双层呼吸（外层散光 + 内层亮核）+
 * 范围装饰（余烬小簇/散点/守夜轮廓）。状态切换时新旧两层
 * 交叉淡入，颜色随不透明度过渡。
 */
function HeartFace({
  state,
  color,
  isDark,
  breath,
  missProgress,
  brightness,
  transition,
  isCurrent,
  patProgress,
}: HeartFaceProps) {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const edgeId = `heartEdge-${uid}`;
  const range = dollHeartRangeFor(state);
  const blackout = range === 'blackout';

  const faceStyle = useAnimatedStyle(() => {
    const gain = dollHeartGainAt(state, breath.value, missProgress.value);
    const boost = state === 'dnd' ? 1 : patBrightnessBoostAt(patProgress.value);
    const body =
      state === 'dnd'
        ? 1
        : Math.min(1, (0.62 + 0.38 * gain * brightness.value) * boost);
    const cross = isCurrent ? transition.value : 1 - transition.value;
    // 小熊式呼吸：心体基本不动，扩散在光晕层。
    return {
      opacity: body * cross,
      transform: [
        {
          scale:
            dollHeartBodyScaleAt(gain) *
            (state === 'sleep' ? 0.84 : 1) *
            (state === 'dnd' ? 1 : 1 + 0.1 * (boost - 1) * 2),
        },
      ],
    };
  });

  // 外层散光：同资产放大 1.16 倍、低透明，与内层同呼吸时钟同相位，
  // 把羽化尾巴再向外推一层，光从心体散进背景而非停在轮廓上。
  const outerStyle = useAnimatedStyle(() => {
    const gain = dollHeartGainAt(state, breath.value, missProgress.value);
    const boost = state === 'dnd' ? 1 : patBrightnessBoostAt(patProgress.value);
    const body =
      state === 'dnd'
        ? 0
        : Math.min(1, (0.62 + 0.38 * gain * brightness.value) * boost);
    const cross = isCurrent ? transition.value : 1 - transition.value;
    return {
      // 浅色下散光 tint 状态色贴白底会成灰边，系数减半保通透；深色不变。
      opacity: (isDark ? 0.35 : 0.16) * body * cross,
      transform: [
        {
          scale:
            dollHeartGlowScaleAt(gain) *
            (state === 'sleep' ? 0.84 : 1) *
            1.16 *
            (state === 'dnd' ? 1 : 1 + 0.1 * (boost - 1) * 2),
        },
      ],
    };
  });

  return (
    <>
      {/* 外层散光守夜时 opacity 恒 0（outerStyle），只留轮廓。 */}
      <Reanimated.View
          testID={isCurrent ? 'heart-feather-outer' : 'heart-feather-outer-prev'}
          pointerEvents="none"
          style={[styles.face, outerStyle]}
        >
          <Image
            testID={isCurrent ? 'heart-feather-outer-image' : undefined}
            source={HEART_FEATHERED}
            style={{ width: HEART_SIZE, height: HEART_SIZE, tintColor: color }}
            resizeMode="contain"
          />
      </Reanimated.View>
      <Reanimated.View
        testID={isCurrent ? 'heart-body' : 'heart-body-prev'}
        pointerEvents="none"
        style={[styles.face, faceStyle]}
      >
        {blackout ? (
          <Svg width={HEART_SIZE} height={HEART_SIZE} viewBox="0 0 200 200">
            <Defs>
              {/* 守夜轮廓渐变：暖灰描边晕到透明，黑体之上只留一圈渐变轮廓。 */}
              <LinearGradient id={edgeId} x1="0%" y1="0%" x2="100%" y2="100%">
                <Stop offset="0%" stopColor="#8A6A4A" stopOpacity={0.8} />
                <Stop offset="55%" stopColor="#3A2A1E" stopOpacity={0.5} />
                <Stop offset="100%" stopColor="#3A2A1E" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Path
              testID={isCurrent ? 'heart-outline' : 'heart-outline-prev'}
              d={HEART_PATH}
              fill="#000000"
              stroke={`url(#${edgeId})`}
              strokeWidth={2}
            />
          </Svg>
        ) : (
          <Image
            testID={isCurrent ? 'heart-body-image' : undefined}
            source={isDark ? HEART_3D[state] : HEART_3D_LIGHT[state]}
            style={{ width: HEART_SIZE, height: HEART_SIZE }}
            resizeMode="contain"
          />
        )}
        {range === 'scattered' ? (
          <View
            testID={isCurrent ? 'heart-scattered-dots' : 'heart-scattered-dots-prev'}
            pointerEvents="none"
            style={styles.scatteredDots}
          >
            {SCATTERED_DOTS.map((dot, index) => (
              <View
                key={index}
                style={[
                  styles.scatteredDot,
                  {
                    left: dot.left,
                    top: dot.top,
                    width: dot.size,
                    height: dot.size,
                    borderRadius: dot.size / 2,
                    backgroundColor: color,
                    shadowColor: color,
                  },
                ]}
              />
            ))}
          </View>
        ) : null}
      </Reanimated.View>
    </>
  );
}

interface ScatterLayerProps {
  layerIndex: number;
  state: DollPresenceState;
  color: string;
  breath: SharedValue<number>;
  missProgress: SharedValue<number>;
  brightness: SharedValue<number>;
  patProgress: SharedValue<number>;
}

/**
 * 单层径向散光：常态是呼吸氛围光晕，轻拍时叠加错峰散出+拖尾。
 * 只有不透明度变化，尺寸静态——散出感来自三层错峰而非膨胀。
 */
function ScatterLayer({
  layerIndex,
  state,
  color,
  breath,
  missProgress,
  brightness,
  patProgress,
}: ScatterLayerProps) {
  const uid = useId().replace(/[^A-Za-z0-9]/g, '');
  const glowId = `heartScatter-${uid}`;
  const layer = PAT_SCATTER_LAYERS[layerIndex];

  const layerStyle = useAnimatedStyle(() => {
    const gain = dollHeartGainAt(state, breath.value, missProgress.value);
    const ambience =
      layer.peakOpacity * 0.55 * gain * brightness.value *
      (state === 'dnd' ? 1 : patBrightnessBoostAt(patProgress.value));
    const patElapsed =
      patProgress.value < 0
        ? -1
        : patProgress.value * PAT_SCATTER_DURATION_MS;
    const pat =
      state === 'dnd'
        ? 0
        : patScatterLayerGainAt(layerIndex, patElapsed, breath.value) *
          brightness.value;
    const boost =
      state === 'dnd' ? 1 : patBrightnessBoostAt(patProgress.value);
    return {
      opacity: Math.min(1, ambience + pat * 1.5),
      transform: [
        {
          scale:
            dollHeartGlowScaleAt(gain) * (1 + 0.35 * (boost - 1) * 2),
        },
      ],
    };
  });

  return (
    <Reanimated.View
      testID={`heart-scatter-${layerIndex}`}
      pointerEvents="none"
      style={[styles.scatterLayer, layerStyle]}
    >
      <Svg
        width={layer.size * rangeScatterSizeFor(state)}
        height={layer.size * rangeScatterSizeFor(state)}
        viewBox="0 0 248 248"
      >
        <Defs>
          <RadialGradient id={glowId} cx="50%" cy="46%" r="50%">
            <Stop offset="0%" stopColor={color} stopOpacity={0.55} />
            <Stop offset="35%" stopColor={color} stopOpacity={0.3} />
            <Stop offset="65%" stopColor={color} stopOpacity={0.13} />
            <Stop offset="85%" stopColor={color} stopOpacity={0.04} />
            <Stop offset="100%" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={124} cy={118} rx={120} ry={112} fill={`url(#${glowId})`} />
      </Svg>
    </Reanimated.View>
  );
}

export function DollBigHeart({
  state,
  color,
  breath,
  missProgress,
  brightness,
  patProgress,
  onPress,
  accessibilityLabel,
  size = STAGE_SIZE,
}: DollBigHeartProps) {
  const { isDark } = useTheme();
  const transition = useSharedValue(1);
  const [prevFace, setPrevFace] = useState<{
    state: DollPresenceState;
    color: string;
  } | null>(null);
  const shownRef = useRef({ state, color });

  // 状态/颜色变化：旧层保留交叉淡出，新层按过渡时长淡入。
  useEffect(() => {
    const shown = shownRef.current;
    if (shown.state === state && shown.color === color) return undefined;
    shownRef.current = { state, color };
    setPrevFace(shown);
    const durationMs = dollHeartTransitionMs(shown.state, state);
    transition.value = 0;
    if (process.env.JEST_WORKER_ID) {
      transition.value = 1;
      return undefined;
    }
    transition.value = withTiming(1, {
      duration: durationMs,
      easing: Easing.inOut(Easing.cubic),
    });
    const timer = setTimeout(() => setPrevFace(null), durationMs + 60);
    return () => clearTimeout(timer);
  }, [state, color, transition]);

  useEffect(
    () => () => {
      cancelAnimation(transition);
    },
    [transition],
  );

  return (
    <Pressable
      testID="doll-big-heart"
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? '发光大爱心，轻拍传暖'}
      onPress={onPress}
      style={({ pressed }) => [
        styles.stage,
        { width: size, height: size },
        pressed && styles.pressed,
      ]}
    >
      <View
        pointerEvents="none"
        style={{
          width: STAGE_SIZE,
          height: STAGE_SIZE,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: size / STAGE_SIZE }],
        }}
      >
      {PAT_SCATTER_LAYERS.map((layer, index) => (
        <ScatterLayer
          key={layer.delayMs}
          layerIndex={index}
          state={state}
          color={color}
          breath={breath}
          missProgress={missProgress}
          brightness={brightness}
          patProgress={patProgress}
        />
      ))}
      {prevFace ? (
        <HeartFace
          state={prevFace.state}
          color={prevFace.color}
          isDark={isDark}
          breath={breath}
          missProgress={missProgress}
          brightness={brightness}
          transition={transition}
          isCurrent={false}
          patProgress={patProgress}
        />
      ) : null}
      <HeartFace
        state={state}
        color={color}
        isDark={isDark}
        breath={breath}
        missProgress={missProgress}
        brightness={brightness}
        transition={transition}
        isCurrent
        patProgress={patProgress}
      />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: {
    width: STAGE_SIZE,
    height: STAGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scatterLayer: {
    position: 'absolute',
    width: STAGE_SIZE,
    height: STAGE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  face: {
    position: 'absolute',
    width: HEART_SIZE,
    height: HEART_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    // 无 shadow：旧 shadowOpacity 0.28 在心外形成暗晕描出轮廓
    // （排查报告根因之一），羽化只靠资产 alpha。
  },
  scatteredDots: {
    position: 'absolute',
    width: HEART_SIZE,
    height: HEART_SIZE,
  },
  scatteredDot: {
    position: 'absolute',
    opacity: 0.85,
    shadowOpacity: 0.8,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  pressed: {
    opacity: 0.94,
  },
});
