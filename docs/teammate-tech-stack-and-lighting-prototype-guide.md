# TimeMate 技术栈说明与灯光控制测试原型 APP 协作指南



## 一、先给结论：保持技术栈一致，非常利于后续整合

你的想法非常正确！TimeMate 移动端采用 **TypeScript + React Native + Expo** 架构。如果你让 AI 用同一套技术栈来做灯光控制测试原型，并且遵循**「底层通信协议层与 UI 展示层分离」**的原则，后续整合并入 TimeMate 时（例如联动我们 3D 沉浸房间里的「书桌暖灯共鸣」或氛围模式切换），几乎可以直接把你的灯光模块文件夹拷贝进来复用，无需重写。

---

## 二、TimeMate 当前使用的语言、框架与工具链

### 1. 移动端主工程（`apps/mobile`）

| 类别 | 具体选型与版本 | 说明 |
| :--- | :--- | :--- |
| **开发语言** | **TypeScript** (`~6.0.3`, `strict: true`) | 全量强类型，路径别名 `@/*` 指向 `./src/*` |
| **核心框架** | **React** (`19.3.0`) + **React Native** (`0.88.1`) | 启用 React Native New Architecture（Hermes 引擎） |
| **应用框架与路由** | **Expo** (`~58.0.25`) + **Expo Router** (`~58.0.31`) | 文件系统路由（页面在 `src/app/`），支持 Android + Web 同构（兼容 iOS） |
| **动画与手势** | `react-native-reanimated` (`~4.7.1`)、`react-native-gesture-handler` (`~3.5.0`) | 流畅原生手势与动画 |
| **3D 渲染（房间场景）** | `three` (`^0.187.0`) + Expo DOM (`'use dom'`) + `react-native-webview` | 仅房间 3D 视图使用，普通业务页均为标准 React Native 组件 |
| **常用 Expo 能力** | `expo-audio`、`expo-camera`、`expo-file-system`、`expo-secure-store`、`@expo/vector-icons` | 音频、相机、本地文件、安全存储与图标库 |
| **构建与打包工具链** | Node.js + npm + Metro Bundler + `expo prebuild` + Android Gradle | 本地直接打包 Android `arm64-v8a` APK；同时支持 `expo start --web` 浏览器调试 |
| **测试与代码检查** | Jest (`jest-expo`) + ESLint (`expo lint`) + `tsc --noEmit` | 单元测试、规范检查与类型校验 |

### 2. 后端服务（`apps/api`，若涉及云端/局域网中转控灯）

- **语言与框架**：Python `>=3.12` + **FastAPI** + SQLAlchemy + PostgreSQL + Redis + WebSocket（使用 `uv` 管理依赖）。
- **局域网明文请求支持**：移动端 `app.json` 已开启 Android `usesCleartextTraffic: true`，支持直接向局域网硬件（如 `http://192.168.x.x` 或 `ws://192.168.x.x`）发送请求。

### 3. 视觉与交互基线（供参考）

- 默认**深色暖调**界面（主背景 `#161412`，暖琥珀高亮色 `#DDA15E`，浅暖文字 `#F3E9DC`），竖屏优先（`portrait`）。

---

## 三、为了让后续整合最省事，原型设计的 3 个关键建议

1. **尽量不引入重型第三方 UI 组件库**
   - 直接使用 React Native 原生组件（`View`、`Text`、`Pressable`、`TextInput`、`ScrollView`、`StyleSheet`）和基础滑块即可，避免引入 NativeBase / Tamagui / UI Kitten 等重型库导致样式或依赖冲突。
2. **严格拆成两层目录（核心！）**
   - **控制协议层（纯 TypeScript，不依赖 UI）**：`src/lighting/lightingService.ts` + `src/lighting/types.ts`，封装开关、亮度、色温、RGB、呼吸/闪烁等统一方法。
   - **交互界面层（React Native 组件）**：`src/lighting/LightingControlPanel.tsx`，只负责界面展示和调用 `lightingService`。
   - 这样合并进 TimeMate 时，我们只需把 `src/lighting/` 复制进主工程，在暖灯交互事件里调用你的 `lightingService` 方法即可。
3. **内置 Mock 调试模式 + 指令日志面板**
   - 即使手边没连上真实灯具硬件，也能在手机/网页上点按钮测试完整逻辑，并在界面底部看到实际发出的指令内容（JSON / 字节流），联调效率极高。

> **关于硬件通信方式的选择提示**：
> - 如果硬件走 **Wi-Fi（HTTP REST / WebSocket / ESP32 局域网）**：直接使用浏览器和 React Native 原生内置的 `fetch` / `WebSocket`，**零原生依赖**，最容易开发和整合。
> - 如果硬件走 **BLE 低功耗蓝牙直连**：推荐使用 `react-native-ble-plx`（注意 BLE 需要通过 `npx expo prebuild` 打真机开发包/APK 测试，不能在普通 Expo Go 中运行，但与 TimeMate 当前的本地 Gradle 打包流完全兼容）。

---

## 四、直接可用的 AI 提示词模板

根据你的硬件通信方式，直接复制下面对应的提示词发给你的 AI 即可（把 `[方括号]` 中的内容按你的实际硬件情况替换或删减）：

### 模板 A：Wi-Fi / 局域网控灯版（HTTP / WebSocket，最轻量、推荐首选）

```markdown
请你帮我用 TypeScript + React Native + Expo（Expo Router）开发一个轻量级的「灯光控制测试原型 APP」，目标是方便后续直接整合进现有的 React Native (0.88) + Expo (SDK 58) 主项目中。

### 1. 技术栈与约束
- 语言与框架：TypeScript（strict 模式）+ React 19 + React Native + Expo Router（文件路由在 `src/app/` 下）。
- UI 实现：仅使用 React Native 原生基础组件（`View`、`Text`、`Pressable`、`TextInput`、`ScrollView`、`StyleSheet`）及 `@expo/vector-icons`，**不要引入** NativeBase、Tamagui、Ant Design 等重型第三方 UI 库。
- 通信方式：使用标准的 `fetch`（或 `WebSocket`）向局域网/云端硬件发送控制指令；请保留可编辑的设备地址输入框（例如 `http://192.168.1.100`），并内置一个「Mock 模拟模式」开关，未连接真实硬件时也可模拟成功响应。
- 视觉风格：竖屏深色暖调风格（背景 `#161412`，卡片 `#221E1A`，主强调色暖琥珀 `#DDA15E`，主文字 `#F3E9DC`）。

### 2. 必须采用「协议层与 UI 层解耦」的目录结构
请将核心代码组织在 `src/lighting/` 目录下，方便后续直接整体迁移：
- `src/lighting/types.ts`：定义标准数据结构，包括：
  - `LightingState`：`power: boolean`、`brightness: number (0-100)`、`colorTempK: number (2200-6500)`、`rgb?: { r: number; g: number; b: number }`、`mode: 'steady' | 'breath' | 'warm_pulse'`
  - `LightingTransportConfig`：设备地址、超时时间、是否开启 Mock 模式
  - `LightingLogEntry`：时间戳、指令摘要、原始 payload、耗时与状态
- `src/lighting/lightingService.ts`：纯 TypeScript 控制服务（不依赖任何 React/UI 代码），提供以下异步方法：
  - `setPower(on: boolean)`
  - `setBrightness(value: number)`
  - `setColorTemp(kelvin: number)`
  - `setPreset(preset: 'warm_lamp' | 'reading' | 'night_dim' | 'off')`
  - `triggerWarmPulse()`（触发一次暖光呼吸共鸣效果）
  - `[如果已有硬件 HTTP/JSON 协议格式，请粘贴在这里；否则先按 REST POST /api/light + JSON 格式实现并预留适配注释]`
- `src/lighting/LightingControlPanel.tsx`：独立的控灯界面组件，包含：
  1. 顶部连接配置栏（设备 IP/URL 输入 + Mock 开关 + 连接状态指示灯）
  2. 电源大开关 + 预设氛围快捷按钮（深夜暖灯 / 专注阅读 / 微光助眠 / 暖光呼吸脉冲）
  3. 亮度（0–100%）与色温（2200K–6500K）调节控件（支持点击步进或拖动）
  4. 底部可折叠的「实时指令日志」面板，展示最近 20 条发送的 payload 和返回结果
- `src/app/index.tsx`：主入口页面，仅挂载 `LightingControlPanel` 并做好安全区（`SafeAreaView`）适配。

### 3. 交付要求
- 先给出完整目录结构与 `types.ts` / `lightingService.ts` 接口定义，再实现 UI 页面。
- 代码保持简洁清晰，无 TypeScript 类型报错，并附上本地启动命令（`npx expo start` / Web 预览方式）和后续替换真实硬件接口的修改点说明。
```

---

### 模板 B：低功耗蓝牙（BLE）直连硬件版（适用于 ESP32 / 蓝牙灯控板）

```markdown
请你帮我用 TypeScript + React Native + Expo（Expo Router）开发一个轻量级的「蓝牙 BLE 灯光控制测试原型 APP」，目标是方便后续直接整合进现有的 React Native (0.88) + Expo (SDK 58, 支持 Android 本地 Gradle 打包) 主项目中。

### 1. 技术栈与约束
- 语言与框架：TypeScript（strict 模式）+ React 19 + React Native + Expo Router。
- 蓝牙库：使用 `react-native-ble-plx`（并做好 Android 12+ 蓝牙权限 `BLUETOOTH_SCAN` / `BLUETOOTH_CONNECT` / 定位权限申请封装）。
- UI 实现：仅使用 React Native 原生基础组件和 `StyleSheet`，不引入重型第三方 UI 库；界面采用竖屏深色暖调（背景 `#161412`，强调色 `#DDA15E`）。
- 必须提供一个「Mock 虚拟设备模式」开关，方便在没有连接真实 BLE 硬件或用 Web 预览 UI 时也能调试全部控灯逻辑。

### 2. 必须采用「蓝牙传输层 + 灯光协议层 + UI 层」解耦结构
请在 `src/lighting/` 下拆分模块，确保后续可直接拷贝进主项目：
- `src/lighting/types.ts`：定义 `LightingState`（开关、亮度 0-100、色温 2200-6500K、RGB、模式）、BLE 设备信息与日志类型。
- `src/lighting/bleTransport.ts`：封装 BLE 扫描、连接、断开、特征值写入（Base64 编码）与状态监听，Service UUID 和 Characteristic UUID 抽成顶部常量配置（`[如有现成 UUID 可填在这里，否则用占位常量]`）。
- `src/lighting/lightingService.ts`：将业务指令（`setPower`、`setBrightness`、`setColorTemp`、`setPreset`、`triggerWarmPulse`）编码为硬件字节/JSON 协议并调用 `bleTransport`（Mock 模式下仅打印和回调日志）。
- `src/lighting/LightingControlPanel.tsx`：包含「扫描/连接 BLE 设备列表」「Mock 开关」「灯光开关/亮度/色温/预设/暖光脉冲按钮」「实时收发日志」。
- `src/app/index.tsx`：挂载 `LightingControlPanel`。

### 3. 交付要求
- 明确列出 `app.json` 所需的 Android BLE 权限配置与 Expo Development Build / 本地 `expo prebuild` 打包注意事项。
- 保证 TypeScript 严格模式无报错，并在协议编码函数处留出清晰注释，方便我填入最终硬件指令字节表。
```

---


