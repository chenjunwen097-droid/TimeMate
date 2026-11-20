# 聊天输入栏与软键盘适配调研

日期：2026-11-18

## 结论

TimeMate 当前输入栏远离键盘，不是某一个手机型号的偶发问题，而是三套键盘避让同时生效：

1. Expo Android 配置使用 `softwareKeyboardLayoutMode: "resize"`，系统会调整应用窗口。
2. 聊天页根节点使用 `KeyboardAvoidingView`，Android 行为为 `height`，会再次根据键盘收缩布局。
3. 输入栏又用 `useKeyboardOverlap()` 计算键盘与窗口的重叠，并把整段键盘高度加成 `paddingBottom`。

因此输入栏可能被窗口调整、`KeyboardAvoidingView` 和底部 padding 重复向上推。截图中的大面积空白与这条路径一致。

推荐保留 Expo 的 `resize` 和 `KeyboardAvoidingView`，删除输入栏底部的手动键盘高度 padding。键盘高度只用于测量自定义表情/附件面板的高度，不能再次作为输入栏的底部内边距。

## 当前实现

- `apps/mobile/app.json` 将 Android 配置为 `softwareKeyboardLayoutMode: "resize"`。
- `apps/mobile/src/messages/ConversationScreen.tsx` 在 Android 使用 `KeyboardAvoidingView behavior="height"`。
- `apps/mobile/src/components/keyboardOverlap.ts` 监听 `keyboardDidShow`，计算 `windowHeight - screenY`。
- `composerBottomPadding()` 把计算结果加入输入栏 `paddingBottom`。
- 现有单元测试明确要求输入栏 padding 随键盘高度增加。这验证的是重复避让逻辑，而不是最终视觉结果。

## 一手资料与含义

### Expo

Expo 的 `app.json` 文档说明：

- `android.softwareKeyboardLayoutMode` 映射到 Android 的 `android:windowSoftInputMode`。
- 默认值是 `resize`。
- 当设置为 `resize` 时，应用需要使用 `KeyboardAvoidingView` 管理键盘布局。

来源：

- [Expo app config: softwareKeyboardLayoutMode](https://docs.expo.dev/versions/latest/config/app/#softwarekeyboardlayoutmode)

### React Native 键盘事件

React Native 0.88 的 `Keyboard` 文档说明：

- Android 只提供 `keyboardDidShow` 和 `keyboardDidHide`。
- 在 Android 10 及以下，如果 activity 使用 `adjustResize` 或 `adjustNothing`，这些事件不会触发。
- 键盘事件包含 `endCoordinates`，其中有 `screenY` 和 `height`。
- `Keyboard.metrics()` 可以读取当前键盘尺寸，`Keyboard.isVisible()` 可以判断键盘是否显示。
- `Keyboard.scheduleLayoutAnimation(event)` 可以把事件中的动画信息交给 `LayoutAnimation`。

来源：

- [React Native Keyboard](https://reactnative.dev/docs/keyboard)
- [React Native 0.88.1 Keyboard.js](https://github.com/facebook/react-native/blob/v0.88.1/packages/react-native/Libraries/Components/Keyboard/Keyboard.js)

### React Native `KeyboardAvoidingView`

React Native 0.88.1 源码说明：

- `KeyboardAvoidingView` 会自动根据键盘调整 `height`、`position` 或底部 `padding`。
- Android 使用 `keyboardDidShow` / `keyboardDidHide`。
- `height` 模式会保存键盘出现前的初始高度，并在键盘出现时将其减去相对键盘高度。
- iOS 使用 `keyboardWillShow` / `keyboardWillHide`，因此可以在键盘动画开始前同步布局。

来源：

- [React Native KeyboardAvoidingView 0.88.1](https://github.com/facebook/react-native/blob/v0.88.1/packages/react-native/Libraries/Components/Keyboard/KeyboardAvoidingView.js)

### Android Insets

AndroidX 的 `WindowInsetsCompat.Type.ime()` 表示输入法窗口所占的 Insets；`WindowInsetsAnimationCompat` 提供键盘 Insets 动画的类型掩码、进度和动画回调。

在现代 edge-to-edge 布局中，应用通常需要分别处理：

- `systemBars()`：状态栏和导航栏。
- `displayCutout()`：刘海或挖孔区域。
- `ime()`：软键盘。
- `systemGestures()` / `mandatorySystemGestures()`：系统手势区域。

来源：

- [Android WindowInsets.Type](https://developer.android.com/reference/android/view/WindowInsets.Type#ime())
- [AndroidX WindowInsetsCompat](https://developer.android.com/reference/androidx/core/view/WindowInsetsCompat)
- [AndroidX WindowInsetsAnimationCompat](https://developer.android.com/reference/androidx/core/view/WindowInsetsAnimationCompat)
- [Android edge-to-edge 官方指南](https://developer.android.com/develop/ui/views/layout/edge-to-edge)
- [AndroidX WindowInsetsCompat 源码](https://github.com/androidx/androidx/blob/androidx-main/core/core/src/main/java/androidx/core/view/WindowInsetsCompat.java)
- [AndroidX WindowInsetsAnimationCompat 源码](https://github.com/androidx/androidx/blob/androidx-main/core/core/src/main/java/androidx/core/view/WindowInsetsAnimationCompat.java)

### iOS

Apple 的 `UIKeyboardLayoutGuide` 要求通过约束让界面响应键盘的显示、收起和移动。这个布局指南随键盘同步移动，比手工拼接键盘通知高度更可靠。

来源：

- [Apple UIKeyboardLayoutGuide](https://developer.apple.com/documentation/uikit/uikeyboardlayoutguide)
- [Apple: Adjusting your layout with keyboard layout guide](https://developer.apple.com/documentation/uikit/adjusting-your-layout-with-keyboard-layout-guide)

React Native 在 iOS 上已经封装了 `keyboardWillShow`、`keyboardWillHide` 和 `KeyboardAvoidingView`，本项目无需直接编写 Swift。

## 推荐架构

### 输入栏

一次只由一层负责避让：

1. 保留 `softwareKeyboardLayoutMode: "resize"`。
2. 聊天页保留 `KeyboardAvoidingView`。
3. Android 使用 `behavior="height"`，iOS 使用 `behavior="padding"`。
4. 普通输入栏底部只增加安全区或固定的 8–12dp 间距，不再增加键盘高度。
5. 删除 `useKeyboardOverlap()` 对输入栏 `paddingBottom` 的参与。

伪代码：

```tsx
<KeyboardAvoidingView
  style={{ flex: 1 }}
  behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
>
  <MessageList />
  <Composer safeAreaBottom={insets.bottom} />
</KeyboardAvoidingView>
```

### 表情、加号和相册切换

键盘高度仍然需要记录，但只用于面板占位：

1. 输入框聚焦时显示键盘。
2. 用户点表情或加号：
   - 读取 `Keyboard.metrics()?.height`；
   - 把高度保存为该会话的 `lastKeyboardHeight`；
   - 调用 `Keyboard.dismiss()` 或让输入框失焦；
   - 键盘关闭后，在底部显示同高面板。
3. 用户再点输入框：
   - 收起面板；
   - 输入框聚焦并恢复键盘。
4. 键盘高度变化后更新 `lastKeyboardHeight`。
5. 从未打开过键盘时使用保守默认高度，例如 300dp。

面板应使用底边固定的普通 View，不使用 `Modal` 从屏幕绝对底部弹出。输入栏和面板应位于同一个 `KeyboardAvoidingView` 的纵向列中，避免输入栏跳动。

### 动画

- iOS 优先跟随 `keyboardWillShow` / `keyboardWillHide` 的 duration 和 easing。
- Android 使用 `keyboardDidShow` / `keyboardDidHide`，并调用 `Keyboard.scheduleLayoutAnimation(event)` 复用系统事件动画。
- 面板切换只动画高度和透明度，不让输入栏做横向或纵向位置动画。

### 键盘关闭后的安全区

键盘关闭时，输入栏需要避开底部导航手势区；键盘打开时，底部 home indicator 属于键盘区域，不应再额外叠加同一段高度。

建议：

- 键盘关闭：`paddingBottom = max(insets.bottom, 8)`。
- 键盘打开：`paddingBottom = 8`，由 `resize` 或 `KeyboardAvoidingView` 提供键盘避让。

如果实际平台仍有系统栏重叠，再单独按 `WindowInsets.Type.systemBars()` 处理，不能把键盘高度重复加进来。

## 对当前代码的具体修改边界

- 删除 `ConversationScreen` 对 `composerBottomPadding(insets.bottom, keyboardOverlap)` 的使用。
- 将 `useKeyboardOverlap()` 替换为只保存键盘高度与可见状态的 `useKeyboardMetrics()`。
- 面板高度读取 `lastKeyboardHeight`。
- 修复后的测试不能只断言“键盘越高，padding 越大”，还应验证：
  - 键盘打开时输入栏底边位于键盘顶部；
  - 键盘关闭时只保留 safe area；
  - 键盘和面板切换时输入栏的全局 Y 坐标不变；
  - 不同键盘高度都得到相同的视觉关系。

## 测试矩阵

| 场景 | Android 小米真机 | Android 其他 | iOS | Web |
| --- | --- | --- | --- | --- |
| 默认高度键盘 | 必测 | 必测 | 必测 | 不适用 |
| 超高/第三方键盘 | 必测 | 必测 | 必测 | 不适用 |
| 手势导航 | 必测 | 必测 | 必测 | 不适用 |
| 刘海/挖孔屏 | 必测 | 抽测 | 必测 | 不适用 |
| 键盘与表情面板切换 | 必测 | 必测 | 必测 | 必测 |
| 键盘与加号面板切换 | 必测 | 必测 | 必测 | 必测 |
| 多行输入增长到最大高度 | 必测 | 必测 | 必测 | 必测 |
| 消息列表滚动时键盘保持 | 必测 | 必测 | 必测 | 抽测 |
| 横屏 | 当前产品锁定竖屏 | 抽测 | 抽测 | 不适用 |
| 悬浮键盘 | 记录限制 | 记录限制 | 不适用 | 不适用 |

悬浮键盘不一定占用完整底部 IME Insets。首版以停靠式键盘为验收标准；遇到悬浮键盘时，输入栏应保持在窗口底部，不承诺跟随悬浮键盘的浮动位置。

## 结论等级

- “当前三层避让造成重复位移”：高置信度，代码与截图一致。
- “删除手动 padding 后，保留 resize + KeyboardAvoidingView 可覆盖主流停靠键盘”：高置信度，有 Expo/React Native 官方文档和源码支持。
- “所有第三方键盘、悬浮键盘均自动贴合”：不能未经测试承诺，必须按测试矩阵真机验证。
