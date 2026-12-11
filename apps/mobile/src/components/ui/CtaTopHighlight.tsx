import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet } from 'react-native';

/**
 * capsule-sea-v6 票01：全站主按钮顶部受光高光（共享唯一实现）。
 *
 * 旧做法是各文件复制 1px 高不透明的实色白条，真机上
 * 生硬、圆弧两端露白。改为横向渐变受光：两端透明 → 中段峰值约
 * 0.35 → 两端透明，高度仍 1px，左右内缩随按钮圆角参数化
 * （药丸默认 14，聊天发送钮等小尺寸传 8）。
 *
 * 调用方负责条件渲染：禁用态 / tone=ink / peach 不渲染本组件。
 */
export function CtaTopHighlight({ inset = 14 }: { inset?: number }) {
  return (
    <LinearGradient
      pointerEvents="none"
      colors={[
        'rgba(255, 250, 232, 0)',
        'rgba(255, 250, 232, 0.35)',
        'rgba(255, 250, 232, 0)',
      ]}
      locations={[0, 0.5, 1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
      style={[styles.highlight, { left: inset, right: inset }]}
    />
  );
}

const styles = StyleSheet.create({
  highlight: {
    position: 'absolute',
    top: 0,
    height: 1,
    borderRadius: 1,
  },
});
