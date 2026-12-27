import { Children, type PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GlassSurface } from './GlassSurface';

export function useDialogBounds() {
  const { width, height } = useWindowDimensions();
  const { top, bottom, left, right } = useSafeAreaInsets();
  // A centered card needs matching clearance on both sides of each axis.
  return {
    width,
    height,
    maxHeight: Math.max(0, height - 2 * Math.max(top, bottom)),
    sideInset: Math.max(left, right),
  };
}

/** Scroll the whole confirmation, including any inline error and both actions. */
export function DialogFrame({ children, gutter = 24 }: PropsWithChildren<{ gutter?: number }>) {
  const { width, maxHeight, sideInset } = useDialogBounds();
  const paddingHorizontal = Math.max(gutter, sideInset);
  return (
    <ScrollView
      style={{ flexGrow: 0, width: Math.min(width, 340 + 2 * paddingHorizontal), maxHeight }}
      contentContainerStyle={{ paddingHorizontal, paddingVertical: 20 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <GlassSurface level="L2" opaque borderRadius={24} contentStyle={styles.card}>
        {children}
      </GlassSurface>
    </ScrollView>
  );
}

export function DialogActions({ children }: PropsWithChildren) {
  const { width, fontScale } = useWindowDimensions();
  // The longest confirmation needs the full row even at modest zoom on a 360dp phone.
  const stack = width < 360 * Math.max(1, fontScale) || fontScale > 1.2;
  return (
    <View style={[styles.actions, !stack && styles.row]}>
      {Children.map(children, button => (
        <View style={!stack && styles.half}>{button}</View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 22, gap: 12 },
  actions: { gap: 10, marginTop: 6 },
  row: { flexDirection: 'row' },
  half: { flex: 1 },
});
