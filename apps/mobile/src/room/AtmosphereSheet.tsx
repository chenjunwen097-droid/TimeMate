import { Ionicons } from '@expo/vector-icons';
import { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import type { RoomAtmosphere } from '@/api/room';
import { fonts, spacing, ThemeColors } from '@/theme';
import { useTheme } from '@/theme/ThemeContext';
import { ATMOSPHERE_OPTIONS } from './roomConfig';

interface AtmosphereSheetProps {
  visible: boolean;
  atmosphere: RoomAtmosphere;
  copresenceEnabled: boolean;
  paired: boolean;
  onSelectAtmosphere: (next: RoomAtmosphere) => void;
  onToggleCopresence: (enabled: boolean) => void;
  onClose: () => void;
}

export function AtmosphereSheet({
  visible,
  atmosphere,
  copresenceEnabled,
  paired,
  onSelectAtmosphere,
  onToggleCopresence,
  onClose,
}: AtmosphereSheetProps) {
  const { colors: themeColors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(themeColors, isDark), [themeColors, isDark]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => undefined}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>窗景氛围与房间偏好</Text>
              <Text style={styles.subtitle}>
                {paired
                  ? '切换后双人房间天色同步；自动模式按各自本地时间流转'
                  : '选择你此刻喜欢的窗外天色与室内光影'}
              </Text>
            </View>
            <Pressable accessibilityLabel="关闭氛围抽屉" onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={themeColors.ink} />
            </Pressable>
          </View>

          <View style={styles.grid}>
            {ATMOSPHERE_OPTIONS.map((option) => {
              const selected = option.key === atmosphere;
              return (
                <Pressable
                  key={option.key}
                  accessibilityRole="button"
                  onPress={() => onSelectAtmosphere(option.key)}
                  style={[styles.optionCard, selected && styles.optionCardSelected]}
                >
                  <View style={styles.optionTop}>
                    <Text style={[styles.optionTitle, selected && styles.optionTitleSelected]}>
                      {option.label}
                    </Text>
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={16} color={themeColors.amberAccentText} />
                    ) : null}
                  </View>
                  <Text style={styles.optionSubtitle}>{option.subtitle}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.prefCard}>
            <View style={styles.prefCopy}>
              <Text style={styles.prefTitle}>房间同在微光提示</Text>
              <Text style={styles.prefBody}>
                仅当双方同时停留在沉浸房间时亮起暖灯双光晕，绝不暴露全站在线状态或最后上线时间。
              </Text>
            </View>
            <Switch
              value={copresenceEnabled}
              onValueChange={onToggleCopresence}
              trackColor={{ false: isDark ? '#3A312B' : '#DFD4C6', true: 'rgba(221,161,94,0.55)' }}
              thumbColor={copresenceEnabled ? themeColors.amberAccentText : '#B0A498'}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function createStyles(themeColors: ThemeColors, isDark: boolean) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: isDark ? 'rgba(10, 8, 7, 0.72)' : 'rgba(42, 32, 22, 0.36)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: themeColors.glassSurfaceStrong,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: themeColors.glassBorder,
    padding: spacing.x4,
    paddingBottom: spacing.x6,
    gap: spacing.x3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x2,
  },
  title: {
    color: themeColors.ink,
    fontFamily: fonts.display,
    fontSize: 19,
    fontWeight: '700',
  },
  subtitle: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: themeColors.glassSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  optionCard: {
    width: '48%',
    borderRadius: 16,
    padding: 12,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
    gap: 4,
  },
  optionCardSelected: {
    backgroundColor: themeColors.amberSoft,
    borderColor: themeColors.amber,
  },
  optionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  optionTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '700',
  },
  optionTitleSelected: {
    color: themeColors.amberAccentText,
  },
  optionSubtitle: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
  },
  prefCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.x3,
    padding: spacing.x3,
    borderRadius: 16,
    backgroundColor: themeColors.glassSurface,
    borderWidth: 1,
    borderColor: themeColors.glassBorder,
  },
  prefCopy: {
    flex: 1,
    gap: 3,
  },
  prefTitle: {
    color: themeColors.ink,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '700',
  },
  prefBody: {
    color: themeColors.inkSoft,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 17,
  },
  });
}
