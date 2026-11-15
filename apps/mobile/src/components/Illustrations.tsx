import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View } from 'react-native';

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
        <Ionicons name="heart" size={15} color="#FF8F9E" />
      </View>
    </View>
  );
}

export function SunsetScene({ tall = false }: { tall?: boolean }) {
  return (
    <LinearGradient
      colors={['#F8C98D', '#D8B8D9', '#9CA8E5']}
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

export function CapsuleArtifact() {
  return (
    <View style={styles.capsuleScene}>
      <View style={styles.capsuleHalo} />
      <LinearGradient
        colors={['rgba(255,255,255,0.9)', 'rgba(181,173,255,0.72)', 'rgba(255,183,186,0.76)']}
        style={styles.capsule}
      >
        <Ionicons name="heart" size={30} color="rgba(255,255,255,0.9)" />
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
    backgroundColor: 'rgba(255,255,255,0.7)',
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
    borderWidth: 4,
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personBlue: {
    left: 35,
    backgroundColor: '#759AE8',
    transform: [{ rotate: '-8deg' }],
  },
  personPeach: {
    right: 34,
    backgroundColor: '#F5A89A',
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
    backgroundColor: '#39445F',
  },
  heart: {
    position: 'absolute',
    top: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sunset: {
    height: 220,
    borderRadius: 26,
    overflow: 'hidden',
  },
  sunsetTall: {
    height: 300,
  },
  sun: {
    position: 'absolute',
    width: 74,
    height: 74,
    borderRadius: 37,
    backgroundColor: 'rgba(255,240,188,0.95)',
    top: 40,
    left: '36%',
  },
  hillBack: {
    position: 'absolute',
    width: '130%',
    height: 150,
    borderRadius: 999,
    backgroundColor: 'rgba(103,93,155,0.5)',
    left: '-18%',
    bottom: -86,
    transform: [{ rotate: '-4deg' }],
  },
  hillFront: {
    position: 'absolute',
    width: '125%',
    height: 125,
    borderRadius: 999,
    backgroundColor: 'rgba(65,62,106,0.78)',
    left: '-10%',
    bottom: -78,
    transform: [{ rotate: '5deg' }],
  },
  cloudPuffA: {
    position: 'absolute',
    width: 72,
    height: 22,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.35)',
    left: 20,
    top: 36,
  },
  cloudPuffB: {
    position: 'absolute',
    width: 48,
    height: 18,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.32)',
    right: 18,
    top: 76,
  },
  capsuleScene: {
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  capsuleHalo: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(206,197,255,0.3)',
  },
  capsule: {
    width: 122,
    height: 158,
    borderRadius: 62,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '20deg' }],
  },
  sparkOne: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 3,
    backgroundColor: '#FFD7C9',
    top: 38,
    right: '23%',
    transform: [{ rotate: '45deg' }],
  },
  sparkTwo: {
    position: 'absolute',
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: '#98A7F2',
    bottom: 38,
    left: '21%',
  },
  treeScene: {
    height: 230,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: 'rgba(236,232,255,0.72)',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  treeGround: {
    width: 230,
    height: 74,
    borderRadius: 110,
    backgroundColor: '#E7C7CC',
    marginBottom: -22,
  },
  treeTrunk: {
    position: 'absolute',
    width: 22,
    height: 98,
    borderRadius: 12,
    backgroundColor: '#8D6D75',
    bottom: 38,
  },
  treeCrown: {
    position: 'absolute',
    borderRadius: 999,
    backgroundColor: '#B8A7E8',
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
    backgroundColor: '#CBBDF2',
  },
  treeCrownThree: {
    width: 90,
    height: 65,
    top: 78,
    right: '22%',
    backgroundColor: '#A997DC',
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
    backgroundColor: '#677DD0',
  },
  miniPersonRight: {
    right: '40%',
    backgroundColor: '#E49C97',
  },
});
