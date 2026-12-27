import { Image, Platform, StyleSheet, type ImageProps } from 'react-native';
import { amberPortrait, iosPortraitFilters } from '../theme/maMaiPortrait';

export function PortraitImage({ amber, style, ...props }: ImageProps & { amber: boolean }) {
  if (amber && Platform.OS === 'ios') {
    const { FilterImage } = require('react-native-svg/filter-image') as typeof import('react-native-svg/filter-image');
    const frame = { ...StyleSheet.flatten(style), filter: undefined };
    return <FilterImage {...props} style={frame} filters={iosPortraitFilters} />;
  }
  return <Image {...props} style={amber ? [style, amberPortrait()] : style} />;
}
