# P6 开发版构建 — 条件检查（2026-12-09）

结论：**本地直接构建的条件不满足**，缺 4 样东西，全部在账号/配置侧，
与代码无关。

## 已满足

- 代码侧就绪：`eas.json` 存在，`app.json` 的 android package 为
  `com.timemate.app`，`node_modules` 已装，tsc / lint / jest 全过。
- `eas-cli` 可用：`npx -y eas-cli@latest whoami` 能跑通（刚下载验证过）。
- 磁盘 149G 空闲，内存 8G——本地装 Android SDK 的硬件条件够。

## 缺失（按依赖顺序）

1. **Expo 账号未登录**：`eas whoami` 返回 `Not logged in`；
   `~/.expo/state.json` 只有 uuid，无 auth 会话。
2. **项目未关联 EAS**：`app.json` 无 `owner`，`extra` 为空，无
   `extra.eas.projectId`。
3. **没有 development 构建配置**：`eas.json` 只有 `preview`
  （internal APK）一个 profile，无 `development` profile。
4. **缺 `expo-dev-client` 依赖**：`package.json` 里没有，开发版构建
   需要它。
5. **本地构建工具链全无**：无 Java、无 Android SDK、无 adb
  （`ANDROID_HOME`/`JAVA_HOME` 均未设置）。

## 可选路径

- **A. EAS 云构建（推荐）**：Williams 登录 Expo 账号（`eas login`，
  需在他的终端/浏览器完成，我无法代登）→ `eas init` 关联项目 →
  `eas.json` 加 `development` profile → `npx expo install expo-dev-client`
  → `eas build --profile development --platform android` → 手机装 APK
  → `npx expo start --dev-client`。构建在 EAS 云端跑，不需要本地 SDK。
- **B. 本地构建**：本机装 JDK 17 + Android SDK cmdline tools + platform
  35 等（数 GB，约 30 分钟以上），再 `npx expo prebuild` / `run:android`。
  仍需真机或模拟器才能跑起来截图，本机目前也没有已连接的设备。
- **C. Web 烟雾检查（折中）**：`npx expo start --web` 在浏览器里看
  布局与光斑大致效果。但 Web 渲染与原生有差（GlassSurface 无 backdrop
  blur、阴影不同），只能做粗验，不能替代 P6 的真机验收。

## P6 截图验收的前提

拿到开发版 APK 并装到真机后，按 ui.md §7 红线逐项核对：L1 零亮斑、
禁冷灰纯黑、点阵盘浅色仍用深咖底、日记信纸深色固定 `#F2ECE4`、
单屏主光斑 ≤2；重点看 Hero 是否过曝、私聊背景是否压闷。
