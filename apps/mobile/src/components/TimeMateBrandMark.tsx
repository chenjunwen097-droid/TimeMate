import { LinearGradient } from 'expo-linear-gradient';
import { Image, Platform, StyleSheet, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeContext';

const DARK_ICON = require('../../assets/icon.png');
const LIGHT_DOLLS_CUTOUT = require('../../assets/images/twin-dolls-cutout.png');

export function TimeMateBrandMark({
  size = 44,
  goldBorder = false,
}: {
  size?: number;
  /** 浅色模式暖金边（首页顶部用）；默认关，登录/配对页不变。深色不受影响。 */
  goldBorder?: boolean;
}) {
  const { isDark, colors } = useTheme();
  const cornerRadius = Math.round((14 / 44) * size);
  const lightImgW = Math.round((34 / 44) * size);
  const lightImgH = Math.round((30 / 44) * size);

  if (isDark) {
    if (Platform.OS === 'web') {
      return (
        <View
          accessibilityLabel="TimeMate 品牌图标"
          style={[
            styles.darkWebOuter,
            {
              width: size,
              height: size,
              borderRadius: cornerRadius,
              backgroundColor: '#2B2017',
              boxShadow:
                '0 0 18px rgba(245, 178, 78, 0.30), 0 0 6px rgba(255, 206, 122, 0.22), 0 4px 12px rgba(0, 0, 0, 0.36)',
            } as unknown as ViewStyle,
          ]}
        >
          <Image
            source={DARK_ICON}
            style={{ width: size, height: size, borderRadius: cornerRadius }}
            resizeMode="cover"
          />
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                borderRadius: cornerRadius,
                padding: 1,
                backgroundImage:
                  'linear-gradient(135deg, rgba(255, 224, 160, 0.88) 0%, rgba(235, 178, 104, 0.24) 40%, rgba(255, 206, 122, 0.72) 100%)',
                WebkitMask:
                  'linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)',
                WebkitMaskComposite: 'xor',
                maskComposite: 'exclude',
              } as unknown as ViewStyle,
            ]}
          />
        </View>
      );
    }

    return (
      <LinearGradient
        accessibilityLabel="TimeMate 品牌图标"
        colors={[
          'rgba(255, 224, 160, 0.88)',
          'rgba(235, 178, 104, 0.24)',
          'rgba(255, 206, 122, 0.72)',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.darkNativeOuter,
          {
            width: size,
            height: size,
            borderRadius: cornerRadius,
          },
        ]}
      >
        <View
          style={[
            styles.darkNativeInner,
            { borderRadius: cornerRadius - 1, backgroundColor: '#1A1511' },
          ]}
        >
          <Image
            source={DARK_ICON}
            style={{ width: size - 2, height: size - 2 }}
            resizeMode="cover"
          />
        </View>
      </LinearGradient>
    );
  }

  return (
    <View
      accessibilityLabel="TimeMate 品牌图标"
      style={[
        styles.brandMark,
        {
          width: size,
          height: size,
          borderRadius: cornerRadius,
          borderColor: goldBorder
            ? 'rgba(217, 164, 65, 0.55)'
            : colors.glassHighlight,
          backgroundColor: goldBorder ? '#FCEFD9' : '#FFFDF9',
          shadowColor: goldBorder ? '#D9A441' : '#8B653B',
          shadowOpacity: goldBorder ? 0.22 : 0.12,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: goldBorder ? 2 : 3 },
          elevation: 3,
        },
      ]}
    >
      <Image
        source={LIGHT_DOLLS_CUTOUT}
        style={{ width: lightImgW, height: lightImgH }}
        resizeMode="contain"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  brandMark: {
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  darkWebOuter: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  darkNativeOuter: {
    padding: 1,
    shadowColor: '#F2AE4E',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 5,
  },
  darkNativeInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
