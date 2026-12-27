import { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  MESSAGE_ACTION_LABELS,
  getMessageActions,
  type ChatMessage,
  type MessageAction,
} from '../../state/partnerChat';
import { useThemeMode, useThemeTokens } from '../../theme';
import { PortraitImage } from '../PortraitImage';
import { pearl } from '../../theme/pearl';
import {
  ARROW_SIZE,
  MENU_GAP,
  MENU_MARGIN,
  computeMessageMenuPosition,
  type MessageAnchorRect,
} from './messageMenuLayout';

export interface MessageActionSheetProps {
  message: ChatMessage | null;
  anchor?: MessageAnchorRect | null;
  isOwn?: boolean;
  viewerId: string;
  nowMs?: number;
  onClose: () => void;
  onAction: (action: MessageAction, message: ChatMessage) => void;
}

const DEFAULT_MENU_WIDTH = 264;
const HEADER_HEIGHT = 56;
const MAMAI_AVATAR = require('../../../assets/images/mamai-avatar.png');

/**
 * WeChat-style anchored long-press popover (`spec.md` §2.3.7 & §6.2).
 * Appears ABOVE the pressed message bubble by default; flips BELOW when the
 * bubble is near the top header/status bar. Fully opaque background prevents
 * underlying message text from ghosting through.
 */
export function MessageActionSheet({
  message,
  anchor = null,
  isOwn = false,
  viewerId,
  nowMs,
  onClose,
  onAction,
}: MessageActionSheetProps) {
  const tokens = useThemeTokens();
  const light = useThemeMode() === 'light';
  const insets = useSafeAreaInsets();
  const screen = useWindowDimensions();
  const [menuSize, setMenuSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    setMenuSize(null);
  }, [message?.id]);

  const now = nowMs ?? Date.now();
  const actions = message ? getMessageActions(message, viewerId, now) : [];
  const rowActions = actions.filter((a) => a !== 'mamai_chat');
  const showMaMaiRow = actions.includes('mamai_chat');

  const menuWidth = Math.min(DEFAULT_MENU_WIDTH, Math.max(220, screen.width - 2 * MENU_MARGIN));
  const maxHeight = screen.height - insets.top - insets.bottom - HEADER_HEIGHT - MENU_GAP - MENU_MARGIN;
  const position =
    anchor && menuSize
      ? computeMessageMenuPosition({
          anchor,
          menuSize,
          screen,
          insets,
          isOwn,
          headerHeight: HEADER_HEIGHT,
        })
      : null;

  return (
    <Modal
      visible={message !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={[styles.root, !anchor && styles.centeredFallback]}>
        <Pressable
          accessibilityLabel="关闭操作菜单"
          accessibilityRole="button"
          onPress={onClose}
          style={[styles.backdrop, light && styles.lightBackdrop]}
        />
        {message ? (
          <View
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width > 0 && height > 0) {
                setMenuSize((prev) =>
                  prev && prev.width === width && prev.height === height
                    ? prev
                    : { width, height },
                );
              }
            }}
            style={[
              styles.popover,
              {
                width: menuWidth,
                maxHeight: Math.max(72, maxHeight),
                backgroundColor: tokens.overlayOpaqueBg,
                borderColor: tokens.l1Border,
                shadowColor: tokens.shadowColor,
              },
              light && [pearl.paperShadow, styles.lightMenu],
              position
                ? { left: position.left, top: position.top }
                : anchor && styles.measuring,
            ]}
          >
            {position?.placement === 'below' ? (
              <View
                pointerEvents="none"
                style={[
                  styles.arrow,
                  styles.arrowTop,
                  {
                    left: position.arrowLeft,
                    backgroundColor: tokens.overlayOpaqueBg,
                    borderColor: light ? tokens.cardRimHighlight : tokens.l1Border,
                  },
                ]}
              />
            ) : null}

            <ScrollView style={styles.scroll}>
              <View style={styles.actionGrid}>
                {rowActions.map((action) => {
                  const destructive = action === 'recall' || action === 'delete';
                  const label = action === 'favorite' && message.favoriteAt
                    ? '取消收藏'
                    : MESSAGE_ACTION_LABELS[action];
                  return (
                    <Pressable
                      key={action}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      onPress={() => onAction(action, message)}
                      style={({ pressed }) => [
                        styles.gridItem,
                        { backgroundColor: light ? 'rgba(251,227,200,0.36)' : tokens.surfaceL1Bg },
                        destructive && { backgroundColor: tokens.dangerBg },
                        pressed && { backgroundColor: tokens.tabBarActiveBg },
                      ]}
                    >
                      <Text
                        style={[
                          styles.actionText,
                          { color: destructive ? tokens.danger : tokens.textPrimary },
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {showMaMaiRow ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={MESSAGE_ACTION_LABELS.mamai_chat}
                  onPress={() => onAction('mamai_chat', message)}
                  style={({ pressed }) => [
                    styles.mamaiRow,
                    { borderTopColor: tokens.l1Border },
                    pressed && { backgroundColor: tokens.tabBarActiveBg },
                  ]}
                >
                  <PortraitImage amber={!light} source={MAMAI_AVATAR} style={styles.avatar} resizeMode="contain" />
                  <Text style={[styles.actionText, { color: tokens.textPrimary }]}>
                    {MESSAGE_ACTION_LABELS.mamai_chat}
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>

            {position?.placement === 'above' ? (
              <View
                pointerEvents="none"
                style={[
                  styles.arrow,
                  styles.arrowBottom,
                  {
                    left: position.arrowLeft,
                    backgroundColor: tokens.overlayOpaqueBg,
                    borderColor: light ? tokens.cardRimHighlight : tokens.l1Border,
                  },
                ]}
              />
            ) : null}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0,0,0,0.28)',
  },
  popover: {
    position: 'absolute',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 10,
    gap: 8,
    shadowOpacity: 0.32,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 12,
  },
  measuring: {
    opacity: 0,
    left: 12,
    top: 12,
  },
  lightBackdrop: { backgroundColor: 'rgba(61,39,26,0.16)' },
  lightMenu: { borderRadius: 20, borderColor: '#FFFFFF' },
  centeredFallback: { alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  gridItem: {
    flexGrow: 1,
    minWidth: 44,
    minHeight: 44,
    maxWidth: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 0,
  },
  actionText: { fontSize: 14, lineHeight: 20, fontWeight: '600', flexShrink: 1, textAlign: 'center' },
  mamaiRow: {
    minHeight: 44,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 8,
    paddingBottom: 2,
    alignItems: 'center',
  },
  avatar: { width: 28, height: 28 },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  arrow: {
    position: 'absolute',
    width: ARROW_SIZE,
    height: ARROW_SIZE,
    transform: [{ rotate: '45deg' }],
  },
  arrowTop: {
    top: -ARROW_SIZE / 2,
    borderLeftWidth: 1,
    borderTopWidth: 1,
  },
  arrowBottom: {
    bottom: -ARROW_SIZE / 2,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
});
