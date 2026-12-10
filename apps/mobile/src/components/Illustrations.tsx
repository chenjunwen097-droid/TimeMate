import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '../theme';
import { useTheme } from '../theme/ThemeContext';
import { type TimeMateTheme } from '../theme/themeTokens';

export function RelationshipOrbs({ compact = false }: { compact?: boolean }) {
  const scale = compact ? 0.82 : 1;
  return (
    <View style={[styles.orbs, { transform: [{ scale }] }]}>
      <View style={[styles.cloud, styles.cloudBack]} />
      <View style={[styles.person, styles.personBlue]}>
        <View style={styles.personFace}>
          <View style={styles.eye} />
          <View style={styles.eye} />
        </View>
      </View>
      <View style={[styles.person, styles.personPeach]}>
        <View style={styles.personFace}>
          <View style={styles.eye} />
          <View style={styles.eye} />
        </View>
      </View>
      <View style={styles.heart}>
        <Ionicons name="heart" size={14} color={colors.amber} />
      </View>
    </View>
  );
}

export function SunsetScene({ tall = false }: { tall?: boolean }) {
  return (
    <LinearGradient
      colors={['#4B3028', '#864E3E', '#DDA15E']}
      start={{ x: 0.15, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={[styles.sunset, tall && styles.sunsetTall]}
    >
      <View style={styles.sun} />
      <View style={styles.hillBack} />
      <View style={styles.hillFront} />
      <View style={styles.cloudPuffA} />
      <View style={styles.cloudPuffB} />
    </LinearGradient>
  );
}

export function CapsuleArtifact({
  sealed = true,
  opened = false,
  durationLabel,
  hintText,
  compact = false,
}: {
  sealed?: boolean;
  opened?: boolean;
  durationLabel?: string;
  hintText?: string;
  compact?: boolean;
} = {}) {
  const iconName: keyof typeof Ionicons.glyphMap = opened
    ? 'sparkles'
    : sealed
      ? 'lock-closed-outline'
      : 'heart';

  return (
    <View style={[styles.capsuleScene, compact && styles.capsuleSceneCompact]}>
      <View style={[styles.capsuleHalo, compact && styles.capsuleHaloCompact]} />
      <LinearGradient
        colors={
          opened
            ? ['rgba(240,198,138,0.46)', 'rgba(217,148,120,0.34)', 'rgba(38,29,23,0.92)']
            : ['rgba(240,198,138,0.38)', 'rgba(156,102,54,0.36)', 'rgba(28,22,18,0.94)']
        }
        start={{ x: 0.16, y: 0 }}
        end={{ x: 0.88, y: 1 }}
        style={[styles.capsule, compact && styles.capsuleCompact]}
      >
        <View style={[styles.capsuleGloss, compact && styles.capsuleGlossCompact]} />
        <View style={styles.capsuleSeam} />
        <View style={[styles.capsuleWaxRing, compact && styles.capsuleWaxRingCompact]}>
          <View style={[styles.capsuleWaxInner, compact && styles.capsuleWaxInnerCompact]}>
            <Ionicons name={iconName} size={compact ? 18 : 26} color="#F7E7CE" />
          </View>
        </View>
        <View style={styles.capsuleWaveRow}>
          <View style={[styles.capsuleWaveBar, { height: compact ? 6 : 8 }]} />
          <View style={[styles.capsuleWaveBar, { height: compact ? 11 : 15 }]} />
          <View style={[styles.capsuleWaveBar, { height: compact ? 8 : 11 }]} />
          <View style={[styles.capsuleWaveBar, { height: compact ? 13 : 18 }]} />
          <View style={[styles.capsuleWaveBar, { height: compact ? 7 : 10 }]} />
        </View>
        {durationLabel ? (
          <Text style={[styles.capsuleDuration, compact && styles.capsuleDurationCompact]}>
            {durationLabel}
          </Text>
        ) : null}
        {hintText ? (
          <Text style={[styles.capsuleHint, compact && styles.capsuleHintCompact]}>
            {hintText}
          </Text>
        ) : null}
      </LinearGradient>
      <View style={[styles.sparkOne, compact && styles.sparkOneCompact]} />
      <View style={[styles.sparkTwo, compact && styles.sparkTwoCompact]} />
    </View>
  );
}

export function PolaroidMiniArtifact() {
  return (
    <View style={styles.miniPolaroid}>
      <View style={styles.miniTape} />
      <View style={styles.miniPolaroidWindow}>
        <View style={styles.miniPolaroidSun} />
      </View>
    </View>
  );
}

export function CapsuleMiniArtifact() {
  return (
    <View style={styles.miniCapsule}>
      <View style={styles.miniCapsuleSeam} />
      <View style={styles.miniCapsuleWax} />
    </View>
  );
}

export function ChatFavoriteMiniArtifact() {
  return (
    <View style={styles.miniFavoriteCard}>
      <View style={styles.miniFavoriteLine} />
      <View style={[styles.miniFavoriteLine, styles.miniFavoriteLineShort]} />
      <View style={styles.miniFavoriteStar}>
        <Ionicons name="star" size={9} color="#1E1814" />
      </View>
    </View>
  );
}

export function DiaryMiniArtifact() {
  return (
    <View style={styles.miniDiary}>
      <View style={styles.miniDiaryMargin} />
      <View style={styles.miniDiaryLine} />
      <View style={styles.miniDiaryLine} />
      <View style={[styles.miniDiaryLine, styles.miniDiaryLineShort]} />
      <View style={styles.miniPen} />
    </View>
  );
}

export function SandboxMiniArtifact() {
  return (
    <View style={styles.miniDome}>
      <View style={styles.miniStem} />
      <View style={styles.miniLeafLeft} />
      <View style={styles.miniLeafRight} />
      <View style={styles.miniSoil} />
    </View>
  );
}

export function ImmersiveRoomMiniArtifact() {
  return (
    <View style={styles.miniRoomArch}>
      <View style={styles.miniRoomGlow} />
      <View style={styles.miniLampShade} />
      <View style={styles.miniLampStem} />
      <View style={styles.miniLampBase} />
    </View>
  );
}

type MemoriesArtPalette = {
  glow: string;
  back: string;
  middle: string;
  front: [string, string];
  border: string;
  frontBorder: string;
  frame: string;
  sun: string;
  line: string;
};

/** 深色版：沿用原写死值，一律不动。 */
const MEMORIES_ART_DARK: MemoriesArtPalette = {
  glow: 'rgba(221, 161, 94, 0.18)',
  back: '#352721',
  middle: '#28303B',
  front: ['#3A2D23', '#231C17'],
  border: 'rgba(233, 185, 127, 0.32)',
  frontBorder: 'rgba(233, 185, 127, 0.55)',
  frame: 'rgba(221, 161, 94, 0.16)',
  sun: '#E9B97F',
  line: 'rgba(242, 235, 225, 0.55)',
};

/**
 * 浅色版（issue 02）：暖纸 / 米白卡面 + 暖金描边，与浅色玻璃卡协调。
 * 前卡起色 paper.bg、太阳与描边 border.selected 取自当前主题（调用方
 * 从 useTheme 的 theme 传进来），与界面其余部分走同一份主题；不要从
 * 静态 LIGHT_THEME 读，否则两处一旦分叉，插画就和界面其他部分漂移。
 * 后 / 中卡与前卡终色为同系暖纸色（surface.nested 与 sectionBar 之间），
 * 线条用深暖棕，保证在浅底上有对比。
 */
function memoriesArtLight(theme: TimeMateTheme): MemoriesArtPalette {
  return {
    glow: 'rgba(221, 161, 94, 0.20)',
    back: '#E3CDA6',
    middle: '#F0E2C8',
    front: [theme.paper.bg, '#F6E7CE'],
    border: 'rgba(217, 155, 82, 0.40)',
    frontBorder: 'rgba(217, 155, 82, 0.60)',
    frame: 'rgba(217, 155, 82, 0.16)',
    sun: theme.border.selected,
    line: 'rgba(140, 83, 25, 0.55)',
  };
}

export function CommonMemoriesArt() {
  const { isDark, theme } = useTheme();
  const art = isDark ? MEMORIES_ART_DARK : memoriesArtLight(theme);
  return (
    <View style={styles.memoriesArtWrap}>
      <View style={[styles.memoriesArtGlow, { backgroundColor: art.glow }]} />
      <View
        style={[
          styles.memoriesArtCard,
          styles.memoriesArtCardBack,
          { backgroundColor: art.back, borderColor: art.border },
        ]}
      />
      <View
        style={[
          styles.memoriesArtCard,
          styles.memoriesArtCardMiddle,
          { backgroundColor: art.middle, borderColor: art.border },
        ]}
      />
      <LinearGradient
        colors={art.front}
        style={[
          styles.memoriesArtCard,
          styles.memoriesArtCardFront,
          { borderColor: art.frontBorder },
        ]}
      >
        <View style={[styles.memoriesArtFrame, { backgroundColor: art.frame }]}>
          <View style={[styles.memoriesArtSun, { backgroundColor: art.sun }]} />
        </View>
        <View style={[styles.memoriesArtLine, { backgroundColor: art.line }]} />
        <View
          style={[
            styles.memoriesArtLine,
            styles.memoriesArtLineShort,
            { backgroundColor: art.line },
          ]}
        />
      </LinearGradient>
    </View>
  );
}

export function SandboxTree() {
  return (
    <View style={styles.treeScene}>
      <View style={styles.treeGround} />
      <View style={styles.treeTrunk} />
      <View style={[styles.treeCrown, styles.treeCrownOne]} />
      <View style={[styles.treeCrown, styles.treeCrownTwo]} />
      <View style={[styles.treeCrown, styles.treeCrownThree]} />
      <View style={[styles.miniPerson, styles.miniPersonLeft]} />
      <View style={[styles.miniPerson, styles.miniPersonRight]} />
    </View>
  );
}

const styles = StyleSheet.create({
  orbs: {
    width: 210,
    height: 120,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  cloud: {
    position: 'absolute',
    backgroundColor: 'rgba(221, 161, 94, 0.14)',
    borderRadius: 999,
  },
  cloudBack: {
    width: 170,
    height: 58,
    bottom: 12,
  },
  person: {
    position: 'absolute',
    bottom: 16,
    width: 74,
    height: 74,
    borderRadius: 34,
    borderWidth: 2,
    borderColor: 'rgba(242,235,225,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personBlue: {
    left: 35,
    backgroundColor: '#5B708A',
    transform: [{ rotate: '-8deg' }],
  },
  personPeach: {
    right: 34,
    backgroundColor: '#C57F64',
    transform: [{ rotate: '7deg' }],
  },
  personFace: {
    flexDirection: 'row',
    gap: 13,
    marginTop: 6,
  },
  eye: {
    width: 6,
    height: 7,
    borderRadius: 3,
    backgroundColor: '#1E1814',
  },
  heart: {
    position: 'absolute',
    top: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#29221C',
    borderWidth: 1,
    borderColor: 'rgba(221,161,94,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sunset: {
    height: 220,
    borderRadius: 20,
    overflow: 'hidden',
  },
  sunsetTall: {
    height: 280,
  },
  sun: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(245, 207, 148, 0.88)',
    top: 40,
    left: '36%',
  },
  hillBack: {
    position: 'absolute',
    width: '130%',
    height: 150,
    borderRadius: 999,
    backgroundColor: 'rgba(46, 33, 27, 0.62)',
    left: '-18%',
    bottom: -86,
    transform: [{ rotate: '-4deg' }],
  },
  hillFront: {
    position: 'absolute',
    width: '125%',
    height: 125,
    borderRadius: 999,
    backgroundColor: 'rgba(22, 18, 15, 0.86)',
    left: '-10%',
    bottom: -78,
    transform: [{ rotate: '5deg' }],
  },
  cloudPuffA: {
    position: 'absolute',
    width: 72,
    height: 22,
    borderRadius: 20,
    backgroundColor: 'rgba(244,236,224,0.18)',
    left: 20,
    top: 36,
  },
  cloudPuffB: {
    position: 'absolute',
    width: 48,
    height: 18,
    borderRadius: 20,
    backgroundColor: 'rgba(244,236,224,0.16)',
    right: 18,
    top: 76,
  },
  capsuleScene: {
    height: 256,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleSceneCompact: {
    height: 162,
  },
  capsuleHalo: {
    position: 'absolute',
    width: 244,
    height: 244,
    borderRadius: 122,
    backgroundColor: 'rgba(221, 161, 94, 0.16)',
  },
  capsuleHaloCompact: {
    width: 152,
    height: 152,
    borderRadius: 76,
  },
  capsule: {
    width: 174,
    height: 228,
    borderRadius: 87,
    borderWidth: 1.8,
    borderColor: 'rgba(245, 212, 164, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 14,
    transform: [{ rotate: '7deg' }],
    overflow: 'hidden',
  },
  capsuleCompact: {
    width: 116,
    height: 148,
    borderRadius: 58,
    gap: 5,
    paddingHorizontal: 10,
  },
  capsuleGloss: {
    position: 'absolute',
    top: 16,
    left: 22,
    width: 42,
    height: 56,
    borderRadius: 22,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: 'rgba(255, 248, 236, 0.36)',
  },
  capsuleGlossCompact: {
    top: 10,
    left: 14,
    width: 28,
    height: 36,
    borderRadius: 14,
  },
  capsuleSeam: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 1,
    backgroundColor: 'rgba(244, 232, 214, 0.20)',
  },
  capsuleWaxRing: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(221, 161, 94, 0.18)',
    borderWidth: 1.5,
    borderColor: 'rgba(244, 214, 170, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleWaxRingCompact: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  capsuleWaxInner: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(163, 74, 62, 0.62)',
    borderWidth: 1,
    borderColor: 'rgba(244, 214, 170, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleWaxInnerCompact: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  capsuleWaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  capsuleWaveBar: {
    width: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(242, 204, 146, 0.64)',
  },
  capsuleDuration: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  capsuleDurationCompact: {
    fontSize: 11,
  },
  capsuleHint: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 12,
  },
  capsuleHintCompact: {
    fontSize: 10,
  },
  sparkOne: {
    position: 'absolute',
    width: 11,
    height: 11,
    borderRadius: 3,
    backgroundColor: colors.amber,
    top: 28,
    right: '18%',
    transform: [{ rotate: '45deg' }],
  },
  sparkOneCompact: {
    width: 8,
    height: 8,
    top: 20,
    right: '22%',
  },
  sparkTwo: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: colors.peach,
    bottom: 28,
    left: '16%',
  },
  sparkTwoCompact: {
    width: 7,
    height: 7,
    bottom: 20,
    left: '20%',
  },
  miniPolaroid: {
    width: 36,
    height: 42,
    borderRadius: 6,
    backgroundColor: '#F2E7D8',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    padding: 4,
    transform: [{ rotate: '-7deg' }],
    alignItems: 'center',
  },
  miniTape: {
    position: 'absolute',
    top: -4,
    width: 14,
    height: 6,
    borderRadius: 2,
    backgroundColor: 'rgba(221, 161, 94, 0.85)',
  },
  miniPolaroidWindow: {
    width: '100%',
    height: 22,
    borderRadius: 3,
    backgroundColor: '#6F5648',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniPolaroidSun: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#E8B872',
  },
  miniCapsule: {
    width: 24,
    height: 42,
    borderRadius: 12,
    backgroundColor: 'rgba(221, 161, 94, 0.34)',
    borderWidth: 1.5,
    borderColor: '#E9B97F',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '14deg' }],
  },
  miniCapsuleSeam: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(242, 235, 225, 0.45)',
  },
  miniCapsuleWax: {
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: '#A94A3E',
    borderWidth: 1,
    borderColor: '#E9B97F',
  },
  miniFavoriteCard: {
    width: 34,
    height: 38,
    borderRadius: 9,
    backgroundColor: 'rgba(221, 161, 94, 0.22)',
    borderWidth: 1.4,
    borderColor: '#E9B97F',
    paddingTop: 11,
    paddingHorizontal: 6,
    gap: 5,
    transform: [{ rotate: '-5deg' }],
  },
  miniFavoriteLine: {
    height: 2,
    borderRadius: 1,
    backgroundColor: '#EFE4D4',
  },
  miniFavoriteLineShort: {
    width: '66%',
  },
  miniFavoriteStar: {
    position: 'absolute',
    right: -4,
    bottom: -4,
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: '#DDA15E',
    borderWidth: 1.2,
    borderColor: '#F6E8D5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniDiary: {
    width: 34,
    height: 40,
    borderRadius: 6,
    backgroundColor: '#EFE4D4',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.45)',
    paddingTop: 11,
    paddingLeft: 10,
    paddingRight: 5,
    gap: 6,
  },
  miniDiaryMargin: {
    position: 'absolute',
    left: 6,
    top: 0,
    bottom: 0,
    width: 1.5,
    backgroundColor: 'rgba(199, 106, 92, 0.65)',
  },
  miniDiaryLine: {
    height: 1.5,
    backgroundColor: '#B7A896',
  },
  miniDiaryLineShort: {
    width: '70%',
  },
  miniPen: {
    position: 'absolute',
    right: -4,
    bottom: 4,
    width: 15,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DDA15E',
    transform: [{ rotate: '-42deg' }],
  },
  miniDome: {
    width: 34,
    height: 38,
    borderTopLeftRadius: 17,
    borderTopRightRadius: 17,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    backgroundColor: 'rgba(134, 190, 169, 0.16)',
    borderWidth: 1.2,
    borderColor: 'rgba(242, 235, 225, 0.42)',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 4,
  },
  miniSoil: {
    width: 26,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#6F5441',
  },
  miniStem: {
    width: 2,
    height: 12,
    backgroundColor: '#A7D4C0',
    marginBottom: -1,
  },
  miniLeafLeft: {
    position: 'absolute',
    left: 8,
    bottom: 14,
    width: 8,
    height: 6,
    borderRadius: 4,
    backgroundColor: '#86BEA9',
    transform: [{ rotate: '-25deg' }],
  },
  miniLeafRight: {
    position: 'absolute',
    right: 8,
    bottom: 16,
    width: 8,
    height: 6,
    borderRadius: 4,
    backgroundColor: '#A6D4C2',
    transform: [{ rotate: '25deg' }],
  },
  treeScene: {
    height: 220,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#231D18',
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  treeGround: {
    width: 230,
    height: 74,
    borderRadius: 110,
    backgroundColor: '#3B2C26',
    marginBottom: -22,
  },
  treeTrunk: {
    position: 'absolute',
    width: 22,
    height: 98,
    borderRadius: 12,
    backgroundColor: '#7A5B47',
    bottom: 38,
  },
  treeCrown: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: '#9C6D44',
  },
  treeCrownOne: {
    width: 120,
    height: 82,
    top: 44,
    left: '28%',
  },
  treeCrownTwo: {
    width: 92,
    height: 86,
    top: 18,
    left: '40%',
    backgroundColor: '#DDA15E',
  },
  treeCrownThree: {
    width: 90,
    height: 65,
    top: 78,
    right: '22%',
    backgroundColor: '#B87F4D',
  },
  miniPerson: {
    position: 'absolute',
    bottom: 34,
    width: 30,
    height: 42,
    borderRadius: 15,
  },
  miniPersonLeft: {
    left: '40%',
    backgroundColor: '#7C93B0',
  },
  miniPersonRight: {
    right: '40%',
    backgroundColor: '#D99478',
  },
  miniRoomArch: {
    width: 34,
    height: 38,
    borderTopLeftRadius: 17,
    borderTopRightRadius: 17,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
    backgroundColor: '#2A211A',
    borderWidth: 1.5,
    borderColor: '#E9B97F',
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingBottom: 6,
    overflow: 'hidden',
  },
  miniRoomGlow: {
    position: 'absolute',
    top: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(233, 185, 127, 0.28)',
  },
  miniLampShade: {
    width: 14,
    height: 8,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: '#F3C88B',
  },
  miniLampStem: {
    width: 2,
    height: 7,
    backgroundColor: '#C8A57E',
  },
  miniLampBase: {
    width: 10,
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: '#E9B97F',
  },
  memoriesArtWrap: {
    width: 116,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
  },
  memoriesArtGlow: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(221, 161, 94, 0.18)',
  },
  memoriesArtCard: {
    position: 'absolute',
    width: 68,
    height: 82,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.32)',
  },
  memoriesArtCardBack: {
    backgroundColor: '#352721',
    transform: [{ rotate: '-14deg' }, { translateX: -12 }],
  },
  memoriesArtCardMiddle: {
    backgroundColor: '#28303B',
    transform: [{ rotate: '12deg' }, { translateX: 12 }],
  },
  memoriesArtCardFront: {
    padding: 8,
    gap: 5,
    justifyContent: 'space-between',
    borderColor: 'rgba(233, 185, 127, 0.55)',
  },
  memoriesArtFrame: {
    flex: 1,
    borderRadius: 8,
    backgroundColor: 'rgba(221, 161, 94, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memoriesArtSun: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#E9B97F',
  },
  memoriesArtLine: {
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(242, 235, 225, 0.55)',
  },
  memoriesArtLineShort: {
    width: '65%',
  },
});
