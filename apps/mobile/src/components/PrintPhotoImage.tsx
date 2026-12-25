import { useState } from 'react';
import {
  Image,
  StyleSheet,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export interface PrintPhotoImageProps {
  uri: string;
  style?: StyleProp<ImageStyle>;
  /** Called once per failed uri so the owner can re-sign (120s TTL). */
  onPhotoError?: () => void;
  brokenLabel?: string;
}

/**
 * Photo-wall print image with honest failure. Signed URLs expire after
 * 120s, so an <Image> mounted later (notes list, polaroid detail) can be
 * handed a dead URL even though the 3D wall texture loaded fine. On error
 * we ask the owner to re-sign and show a labelled placeholder instead of
 * a silent blank; when the fresh uri arrives the image renders again.
 */
export function PrintPhotoImage({
  uri,
  style,
  onPhotoError,
  brokenLabel = '照片暂时读不到',
}: PrintPhotoImageProps) {
  const [failedUri, setFailedUri] = useState<string | null>(null);

  if (failedUri === uri) {
    return (
      <View style={[style as StyleProp<ViewStyle>, styles.broken]}>
        <Text style={styles.brokenLabel}>{brokenLabel}</Text>
      </View>
    );
  }

  return (
    <Image
      source={{ uri }}
      style={style}
      resizeMode="cover"
      onError={() => {
        setFailedUri(uri);
        onPhotoError?.();
      }}
    />
  );
}

const styles = StyleSheet.create({
  broken: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(143, 98, 57, 0.35)',
    paddingHorizontal: 6,
  },
  brokenLabel: {
    color: '#F6E5CC',
    fontSize: 11,
    fontWeight: '600',
    textAlign: 'center',
  },
});
