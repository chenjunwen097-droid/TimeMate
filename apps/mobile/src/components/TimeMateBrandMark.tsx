import { StyleSheet, View } from 'react-native';

export function TimeMateBrandMark({ size = 44 }: { size?: number }) {
  const scale = size / 44;
  return (
    <View
      accessibilityLabel="TimeMate 品牌图标"
      style={[
        styles.brandMark,
        {
          width: size,
          height: size,
          borderRadius: Math.round(15 * scale),
        },
      ]}
    >
      <View
        style={[
          styles.brandLogoGlow,
          {
            width: Math.round(34 * scale),
            height: Math.round(34 * scale),
            borderRadius: Math.round(17 * scale),
          },
        ]}
      />
      <View
        style={[
          styles.brandMiniBlob,
          styles.brandMiniBlue,
          {
            width: Math.round(19 * scale),
            height: Math.round(18 * scale),
            borderRadius: Math.round(9 * scale),
            left: Math.round(4 * scale),
            bottom: Math.round(9 * scale),
            gap: Math.max(2, Math.round(3 * scale)),
          },
        ]}
      >
        <View style={styles.brandMiniEye} />
        <View style={styles.brandMiniEye} />
      </View>
      <View
        style={[
          styles.brandMiniBlob,
          styles.brandMiniPeach,
          {
            width: Math.round(19 * scale),
            height: Math.round(18 * scale),
            borderRadius: Math.round(9 * scale),
            right: Math.round(4 * scale),
            bottom: Math.round(9 * scale),
            gap: Math.max(2, Math.round(3 * scale)),
          },
        ]}
      >
        <View style={styles.brandMiniEye} />
        <View style={styles.brandMiniEye} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  brandMark: {
    backgroundColor: '#1E1814',
    borderWidth: 1,
    borderColor: 'rgba(233, 185, 127, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    transform: [{ rotate: '-5deg' }],
  },
  brandLogoGlow: {
    position: 'absolute',
    backgroundColor: 'rgba(221, 161, 94, 0.24)',
  },
  brandMiniBlob: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#F2EBE1',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandMiniBlue: {
    backgroundColor: '#667D99',
  },
  brandMiniPeach: {
    backgroundColor: '#CE866A',
  },
  brandMiniEye: {
    width: 2.5,
    height: 2.5,
    borderRadius: 1.5,
    backgroundColor: '#1E1713',
  },
});
