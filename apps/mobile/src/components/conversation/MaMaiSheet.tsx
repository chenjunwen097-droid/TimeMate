import type { ReactNode } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { maMaiSheetHeight } from '../../state/partnerChat';
import { X } from 'lucide-react-native';
import { PEARL_GLOW_TOKENS, useThemeMode, useThemeTokens } from '../../theme';
import { pearl } from '../../theme/pearl';
import { IconButton } from '../Buttons';
import { WarmLightSide } from '../AmberReflections';
import { WarmBackdrop } from '../Screen';

export interface MaMaiSheetProps {
  visible: boolean;
  onClose: () => void;
  /** 0.85–0.90 of screen height; clamped by maMaiSheetHeight. */
  heightFraction?: number;
  /** Measured partner bar, excluding the system status bar. */
  partnerHeaderHeight?: number;
  title?: string;
  /** Hide default shell header when embedding a child that renders its own header (e.g. MaMaiChatContent). */
  showHeader?: boolean;
  children?: ReactNode;
}

/**
 * MaMaiSheet host shell (`spec.md` §2.3.7): 85%–90% screen-height drawer
 * over the partner chat, leaving the underlying partner header visible
 * above it. The sheet background is fully opaque (overlayOpaqueBg) so no
 * underlying text ghosts through (`spec.md` §6.2).
 */
export function MaMaiSheet({
  visible,
  onClose,
  heightFraction,
  partnerHeaderHeight = 0,
  title = '麦麦 · 你的私密关系助手',
  showHeader = true,
  children,
}: MaMaiSheetProps) {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  // On short screens a large-text header can occupy more than 15% of the screen.
  const sheetHeight = Math.min(
    maMaiSheetHeight(screenHeight, heightFraction),
    Math.max(0, screenHeight - insets.top - partnerHeaderHeight),
  );

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Top strip stays transparent so the partner header shows through. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="关闭麦麦抽屉"
          onPress={onClose}
          style={[styles.backdrop, light && styles.lightBackdrop]}
        />
        <View
          style={[
            styles.sheet,
            !showHeader && styles.sheetFlush,
            {
              height: sheetHeight,
              // A Modal sits outside Screen. Match its bottom inset so the
              // embedded composer subtracts it from the live keyboard height.
              paddingBottom: showHeader ? Math.max(14, insets.bottom) : insets.bottom,
              backgroundColor: tokens.overlayOpaqueBg,
              borderColor: tokens.l1Border,
            },
            light ? styles.lightSheet : styles.darkSheet,
          ]}
        >
          {!light && (
            <View pointerEvents="none" style={styles.lamp}>
              <WarmBackdrop variant="mamai" />
            </View>
          )}
          <View style={showHeader ? styles.header : styles.headerFlush}>
            <View
              style={[styles.grabber, light ? styles.lightGrabber : { backgroundColor: tokens.textSecondary }]}
            />
            {showHeader ? (
              <View style={styles.headerRow}>
                <Text style={[styles.title, { color: tokens.textPrimary }, light && pearl.sectionTitle]}>
                  {title}
                </Text>
                <IconButton icon={X} label="关闭" size={36} onPress={onClose} />
              </View>
            ) : null}
          </View>
          <View style={[styles.contentSlot, !showHeader && styles.contentSlotFlush, styles.readingColumn]}>
            <WarmLightSide.Provider value="left">
              {children ?? (
                <Text style={[styles.placeholder, { color: tokens.textSecondary }]}>
                  麦麦对话内容区（由 FE-08 接入）
                </Text>
              )}
            </WarmLightSide.Provider>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(22,13,12,0.18)',
  },
  lightBackdrop: { backgroundColor: 'rgba(61,39,26,0.14)' },
  lamp: { ...StyleSheet.absoluteFill, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  darkSheet: { boxShadow: '0 -6px 22px rgba(16,6,5,0.36)' },
  lightSheet: {
    borderColor: '#FFFFFF',
    boxShadow: '0 -6px 22px rgba(167,122,99,0.18), inset 0 2px 4px #FFFFFF',
  },
  lightGrabber: { height: 4, width: 40, backgroundColor: PEARL_GLOW_TOKENS.border, opacity: 1 },
  readingColumn: { alignSelf: 'center', maxWidth: 600, width: '100%' },
  sheet: {
    borderTopWidth: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sheetFlush: {
    paddingHorizontal: 0,
  },
  header: { gap: 10 },
  headerFlush: { paddingBottom: 4 },
  grabber: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    opacity: 0.5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  contentSlot: {
    flex: 1,
    paddingTop: 14,
  },
  contentSlotFlush: {
    paddingTop: 0,
  },
  placeholder: { fontSize: 13, textAlign: 'center', paddingTop: 32 },
});
