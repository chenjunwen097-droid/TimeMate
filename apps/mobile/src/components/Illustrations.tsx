import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '../theme';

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
            ? ['rgba(233,185,127,0.42)', 'rgba(217,148,120,0.34)', 'rgba(42,33,27,0.92)']
            : ['rgba(221,161,94,0.32)', 'rgba(138,94,58,0.44)', 'rgba(28,23,19,0.96)']
        }
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={[styles.capsule, compact && styles.capsuleCompact]}
      >
        <View style={styles.capsuleWaxRing}>
          <Ionicons name={iconName} size={compact ? 22 : 28} color={colors.amberBright} />
        </View>
        {durationLabel ? <Text style={styles.capsuleDuration}>{durationLabel}</Text> : null}
        {hintText ? <Text style={styles.capsuleHint}>{hintText}</Text> : null}
      </LinearGradient>
      <View style={styles.sparkOne} />
      <View style={styles.sparkTwo} />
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
    height: 184,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleSceneCompact: {
    height: 146,
  },
  capsuleHalo: {
    position: 'absolute',
    width: 176,
    height: 176,
    borderRadius: 88,
    backgroundColor: 'rgba(221, 161, 94, 0.14)',
  },
  capsuleHaloCompact: {
    width: 136,
    height: 136,
    borderRadius: 68,
  },
  capsule: {
    width: 130,
    height: 162,
    borderRadius: 65,
    borderWidth: 1.5,
    borderColor: 'rgba(233, 185, 127, 0.52)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
    transform: [{ rotate: '8deg' }],
  },
  capsuleCompact: {
    width: 104,
    height: 132,
    borderRadius: 52,
  },
  capsuleWaxRing: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(221, 161, 94, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleDuration: {
    color: colors.ink,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '700',
  },
  capsuleHint: {
    color: colors.amberBright,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  sparkOne: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 3,
    backgroundColor: colors.amber,
    top: 28,
    right: '24%',
    transform: [{ rotate: '45deg' }],
  },
  sparkTwo: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.peach,
    bottom: 28,
    left: '22%',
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
});
