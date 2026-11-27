# 移动端 3D 沉浸式虚拟房间（Immersive Room）标杆产品与 Expo / React Native 技术实现深度调研报告

- **关联特性**：`Immersive Room`（全屋第一人称多视点漫游 + 竖屏 `9:16` 构图 + 零悬浮圆点的多步具身器物交互动画）
- **调研日期**：2026-11-26
- **当前移动端基线（`apps/mobile/package.json`）**：
  - `expo: ~58.0.25`、`expo-router: ~58.0.31`、`expo-audio: ~58.0.12`、`expo-file-system: ~58.0.13`
  - `react: 19.3.0`、`react-dom: 19.3.0`、`react-native: 0.88.1`（New Architecture / Hermes）
  - `react-native-reanimated: ~4.7.1`、`react-native-gesture-handler: ~3.5.0`、`react-native-worklets: ^0.13.1`
  - 构建目标：Windows 本地 Gradle Autolinking 构建 Android `arm64-v8a` APK + Expo Web 双端同构
- **三大核心产品诉求**：
  1. **全屋第一人称多机位 + 自由环顾（Bounded Look-Around + Multi-Station Dolly）**：摒弃单张静态裁切底图，支持在房间内多个锚点机位（书桌暖灯、书架、暗房晾片墙、沙发/窗边黑胶角）之间平滑推进过渡，并在每个机位支持带阻尼边界的左右/上下环顾（Yaw / Pitch）。
  2. **原生竖屏（`9:16`）空间构图**：每个视点与特写镜头均针对手机竖屏垂直视场角（Vertical FOV）设计，拒绝把 `16:9` 横图硬裁切放大导致的局促失真。
  3. **零 UI 悬浮圆点（Zero Floating Dots / Diegetic Interaction）与多步拟真器物动画**：所有交互直接作用于器物本体——例如写日记完整经历「从书架抽出日记本 → 捧至书桌放下 → 翻开硬壳封面 → 在纸页上书写 → 合上书本 → 推回书架槽位」的连贯 3D 动画；以及胶片暗盒拉片、举至暖灯下负片显影转正片 Shader、木夹挂起拍立得微摆与 3D 翻转看背面手记。

---

## 执行摘要（Executive Summary）

1. **移动端 3D 房间的成功范式不是“自由双摇杆 FPS 漫游”，而是“节点式机位状态机 + 单指直觉具身操控”**：
   - 从《未上锁的房间》（*The Room*）、《达芬奇密室》（*The House of Da Vinci*）到竖屏治愈系 3D 房间《*Dustbunny*》与《恋与深空》牵绊书房，移动端最顶级的第一人称空间体验均采用 **受控相机图（Node-Based Camera Graph）**：预设多个黄金构图机位，机位内提供带弹簧阻尼边界的轻扫环顾（Bounded Yaw/Pitch），点击器物沿样条曲线（Spline Dolly）平滑推近至操作特写，并通过手势沿物体物理轴向直接推拉/翻开（Direct Touch Manipulation），彻底消除廉价的 UI 悬浮提示红点或白圈。
2. **技术路线最优解：推荐方案二 —— Expo DOM Components（`'use dom'`）+ 标准 Web `three`（WebGL2）+ `@react-three/fiber` v9 + `@react-three/drei`**：
   - 经核查 TimeMate 现有依赖，项目已内置 `expo: ~58.0.25` 与 `react-dom: 19.3.0`。利用 Expo 官方 [DOM Components（`'use dom'`）](https://docs.expo.dev/guides/dom-components/)，可在 Android Chromium System WebView 与 iOS `WKWebView` 中直接运行原生硬件加速 **WebGL2**，并在 Expo Web 端零开销直出为标准 DOM。
   - 相比方案一（`expo-gl` + `@react-three/fiber/native`），`'use dom'` **彻底规避了 Hermes 下 `GLTFLoader` 的 `ArrayBuffer/Blob` 崩溃缺陷、无 WebWorker 无法使用 Draco/KTX2 压缩纹理解码、以及无法在翻开的 3D 书页上挂载真实 HTML `<textarea>` 输入框的致命短板**；相比方案三（`react-native-filament`），无需维护严格锁版本的桌面端 `matc` 离线 `.filamat` Shader 编译链；相比方案四（内嵌 Unity/Godot），避免了 **50–120 MB** 的 APK 体积膨胀、双工程割裂与冷启动黑屏。
3. **资产与多步交互管线最优解：“Blender 烘焙光照贴图房间壳体（`< 15k` 面）+ 骨骼动画与程序化样条混合驱动（Hybrid Rigged GLB + Spline State Machine）”**：
   - 静态房间硬装与光影采用 **Blender Cycles 离线烘焙 Lightmap**（零实时阴影贴图开销，毫秒级切换晨光/午后/晚霞/暖灯/雨夜氛围）叠加 **1 盏动态暖灯点光源（`THREE.PointLight`）** 提供器物高光与暖灯共鸣脉冲。
   - 多步写日记动画切忌做成整屋一段死板的烘焙长动画，而应采用 **空间位移程序化插值（Catmull-Rom 样条 + 四元数 `slerp`）+ 书本自身骨骼关键帧（封面开合 `0°–180°`、书脊弯曲、翻页）+ `<Html transform>` 3D 透视纸面输入框** 的三层解耦架构。

---

## 第一部分：标杆移动端 3D 虚拟房间应用与游戏拆解（视觉、镜头与交互范式）

### 1.1 《The Room》系列（Fireproof Games）与《The House of Da Vinci》（Blue Brain Games）—— 节点式镜头与直觉触控黄金标准

- **一级信源**：
  - Barry Meade（Fireproof Games 联合创始人）GDC Europe 2014 官方复盘演讲：[*Making The Room: How We Got There and What We've Learned*（GDC Vault）](https://www.gdcvault.com/play/1020776/Making-The-Room-How-We)
  - Fireproof Games 官方产品技术档案：[*The Room* Official Game Page](https://www.fireproofgames.com/games/the-room)
  - Blue Brain Games 官方文档：[*The House of Da Vinci* Official Site](https://www.bluebraingames.com/the-house-of-da-vinci/)
- **镜头系统设计（Node-Based Camera Graph）**：
  - **拒绝双摇杆自由行走**：Fireproof Games 在 GDC 复盘中明确指出，触屏设备缺乏物理摇杆回中反馈，传统 FPS 自由移动会迅速导致玩家迷失方向、撞墙穿模并浪费移动端渲染预算。
  - **锚点机位 + 样条推轨（Spline Dolly）+ 局部环顾**：整个空间被建模为一张有向图（Camera Node Graph）。玩家处于房间主视点时可单指轻扫做受限视角观察；双击/双指捏合点击书桌、抽屉或机关盒时，相机沿预设的三次样条路径平滑推进（`LookAt` 目标同步插值）至子机位（Sub-Node）；双指捏合缩小（Pinch-in）或点击左上角返回手势即可沿逆路径丝滑退回上一级视点。
- **零 UI 按钮的具身触控（Direct Manipulation over Abstract HUD）**：
  - 彻底取消“点击右下角【打开】按钮”或满屏悬浮感叹号。抽拉书本、拨动胶片、滑开暗盒盖板全部采用 **屏幕空间切向投影映射（Screen-Space Tangent Projection）**：将手指在 2D 屏幕上的滑动向量 $\vec{v}_{\text{screen}}$ 点乘 3D 机构运动轴在屏幕空间的投影向量 $\vec{a}_{\text{proj}}$，实时驱动机构动画归一化进度 $t \in [0, 1]$。
  - **视听阻尼补偿“重量感”**：触屏玻璃没有物理阻力，*The Room* 与 *The House of Da Vinci* 通过**惯性阻尼（Damped Inertia）+ 分阶段微音效（木槽摩擦声、书壳落桌沉闷声、锁扣卡入清脆声）+ 阈值吸附（超过 `t > 0.65` 松手自动吸附完成，低于则回弹）**建立强烈的实物质感。

### 1.2 《Dustbunny: Emotions to Plants》（Antientropic）—— 原生竖屏 `9:16` 治愈系情绪房间

- **一级信源**：
  - Antientropic 官方主页与开发志：[*Dustbunny: Emotions to Plants* Official Website](https://www.dustbunnygame.com/)
- **竖屏 `9:16` 构图法则（Vertical Spatial Staging）**：
  - 绝大多数 PC 移植 3D 游戏在竖屏下显得狭窄，是因为家具按横向一字排开。*Dustbunny* 基于 Unity 专为单手竖屏握持设计，采用 **前-中-远三层纵向叠景构图**：
    - **画面上 1/3（远景/高处）**：高挑的复古木格窗、窗外天气变化、垂挂绿植与墙面挂饰/晾片绳；
    - **画面中 1/3（视觉核心）**：书桌台面、暖灯、茶杯或绿植盆栽主体；
    - **画面下 1/3（近景交互区）**：拇指单手自然触达区域，在切换至情绪卡片（Care Cards / Journaling）特写时，将纸张抬升至屏幕上中区，天然为移动端软键盘或手势区预留底部安全空间。
- **具身情绪书写（Diegetic Journaling）**：
  - 情绪记录不是弹出冰冷的原生表单弹窗，而是抽出一张带有纸张肌理的实体卡片（Care Card），相机微微俯仰聚焦、背景虚化降噪，让书写行为成为房间抚慰仪式的一部分。

### 1.3 《恋与深空》（叠纸游戏 Infold / Papergames）牵绊书房与《Bondee（啫喱）》—— 移动端相机状态机、射线分层与烘焙光影

- **一级信源**：
  - 叠纸游戏官方站点：[《恋与深空》官网](https://deepspace.papegames.cn/) / [*Love and Deepspace* Global Official](https://loveanddeepspace.infoldgames.com/)
  - Unite Shanghai 官方技术专场披露：《恋与深空》引擎团队关于室内高精度场景 `RendererGroupRenderer` 静态合批裁剪、自定义 SRP 半阴影优化与骨骼布料物理系统的架构分享
  - Metadream 官方站点：[*Bondee* Official Website](https://www.bondee.com/)
- **相机状态机与弹性边界钳制（Damped Rotation Clamping）**：
  - 《恋与深空》第一人称书房/倾心互动采用严谨的四态相机状态机：`RoomOverview`（主视点环顾）→ `Transitioning`（机位过渡中锁定误触）→ `StationFocus`（局部台面/书架微距）→ `PropInteraction`（专属器物动作）。
  - 在第一人称左右环顾时，不使用生硬的 `Math.clamp` 硬截断（会导致滑到边缘像撞上无形玻璃墙一样突兀卡死），而是采用 **橡皮筋阻尼衰减（Rubber-band Soft Clamping）+ 球面线性插值（`Quaternion.slerp`）**：接近最大偏航角（如 `±30°`）时阻尼系数指数递增，松手后柔和回弹至舒适视域内。
- **分层射线检测（Layered Raycasting）**：
  - 为避免远景点击小物件点不中、近景点击时又被大区域碰撞体拦截，交互层拆分为两级碰撞体：
    - `Layer 1 (Station Zone Colliders)`：仅在全景机位生效的隐形粗粒度包围盒（点击书架任意区域即推近至书架机位）；
    - `Layer 2 (Fine Prop Colliders)`：进入书架/书桌机位后激活精细器物碰撞体（此时点击特定日记本背脊即可触发抽出动画）。
- **“烘焙全局光照 + 单一动态暖光源”性能铁律**：
  - 无论是《恋与深空》室内静态批次优化还是 *Bondee* 的低功耗 3D 小窝，移动端保持低发热的核心技巧都是：**90% 以上的漫反射软阴影、墙角环境光遮蔽（AO）和窗外天光全部预烘焙进静态光照贴图（Baked GI / Lightmap）**，运行时仅保留 **1–2 盏不投射昂贵实时阴影贴图（Shadow Map）的局部动态点光源（Point Light）**，用于驱动琥珀台灯开关渐变与器物表面的实时高光反射（Specular Highlight）。

### 1.4 《Kind Words / Kind Words 2》（Popcannibal）与《Assemble with Care》（ustwo games）—— 深夜暖灯庇护所美学与夸张可读的器物动画

- **一级信源**：
  - Popcannibal（Ziba Scott & Luigi Guatieri）官方页：[*Kind Words*](https://popcannibal.com/kindwords/) / [*Kind Words 2*](https://popcannibal.com/kindwords2/)
  - ustwo games 官方页与主程 Matthew Newcombe 技术美术复盘：[*Assemble with Care* Official Site](https://www.assemblegame.com/)
- **温暖庇护所色彩控制（Controlled Warm Shadows）**：
  - *Kind Words* 证明了低多边形（Stylized Low/Mid-Poly）配合暖琥珀台灯、窗外夜色对比与本地白噪音/Lo-Fi 音乐，只需极小资产体量就能营造极强的情感安全感（与 TimeMate `#161412` 深暖炭底 + `#DDA15E` 琥珀暖灯定位高度契合）。
  - ustwo games 在 *Assemble with Care* 的渲染复盘中强调：**绝不使用引擎默认的纯黑死灰阴影**，而是在 Shader 中将暗部阴影向深暖棕紫色偏移，并在操作拆解特写物件（如复古胶片相机、磁带机、怀表）时轻微压暗/柔化背景明度，自然引导视线聚焦于手中器物，无需任何高亮描边或 UI 箭头。
- **物理可读性优于纯刚体物理（Kinematic Readability over Raw Physics）**：
  - ustwo 团队总结：如果完全依赖物理引擎（RigidBody 碰撞）去拿取书本或合上盖子，极易出现穿模、抖动或手感失控。所有多步器物交互（拧开、抽出、翻页、扣合）都应采用 **精心调校过缓动曲线（Anticipation 预备微动 + Overshoot 轻微过冲回弹）的受控运动学动画（Kinematic / Keyframed + Spring）**。

### 1.5 Bruno Simon《My Room in 3D》—— WebGL / Three.js 烘焙书房性能标杆

- **一级信源**：
  - 线上实机演示：[my-room-in-3d.vercel.app](https://my-room-in-3d.vercel.app/)
  - 完整开源仓库（含着色器与 Three.js 渲染设置）：[`github.com/brunosimon/my-room-in-3d`](https://github.com/brunosimon/my-room-in-3d)
- **核心工程指标与手法**：
  1. **零实时灯光计算**：全屋家具、桌面设备、书架与墙面在 Blender Cycles 中完成高精度光线追踪烘焙，导出后在 Three.js 中直接使用自定义无光照材质（Unlit `ShaderMaterial` / `MeshBasicMaterial`）采样烘焙贴图，GPU 片元着色器开销极低。
  2. **合批压缩 Draw Calls**：将房间内数百个静态小摆件按共用烘焙贴图合并为极少数静态网格（Merged Static Meshes），将每帧 CPU→GPU Draw Calls 压制在个位数至十余次，仅将需要独立运动的物件（椅子旋转、屏幕发光、动态小道具）保留为独立 `Object3D` 节点。
  3. **移动端像素比封顶**：强制执行 `renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))`，避免旗舰手机 `3x` DPR 导致片元填充率（Fill-rate）飙升至 `2.25` 倍引发掉帧与发烫。

---

## 第二部分：Expo 58 / React Native 0.88 / React 19 下四大移动端 3D 实现方案深度对比

结合 TimeMate 的真实工程约束（`expo: ~58.0.25`、`react: 19.3.0`、`react-dom: 19.3.0`、`react-native: 0.88.1` New Architecture、Windows 本地 Gradle 构建 `arm64-v8a` APK + Web 同构），我们对四种主流技术路径逐一核查官方文档与底层实现边界。

### 2.1 四大方案全景权衡矩阵

| 评估维度 | 方案一：`expo-gl` + `three` + `@react-three/fiber/native` (v9) | 方案二（推荐）：Expo `'use dom'` (`WebView`) + 标准 Web `three` / R3F v9 (WebGL2) | 方案三：`react-native-filament` (Margelo / Google Filament C++) | 方案四：内嵌游戏引擎 (`@azesmway/react-native-unity` / `react-native-godot`) |
| :--- | :--- | :--- | :--- | :--- |
| **底层图形管线** | `GLView` JSI C++ 桥接 OpenGL ES 3.0（模拟 WebGL 子集） | Android Chromium System WebView / iOS `WKWebView` 原生硬件加速 **WebGL2** | 原生 C++ Filament（iOS Metal / Android Vulkan & OpenGL ES） | 完整 Unity（IL2CPP + URP）或 `libgodot` 原生引擎运行时 |
| **React 19 兼容性** | R3F v9 原生支持 React 19，但 `/native` 依赖链易受 Expo SDK 升级波及 | **100% 原生契合**（标准 `react@19.3` + `react-dom@19.3` + R3F v9） | 支持 RN 新架构（Fabric/JSI），独立于 `react-dom` | 仅作为原生黑盒 View 桥接，内部需用 C# / GDScript 编写逻辑 |
| **GLB / Draco / KTX2 加载** | **高风险痛点**：Hermes 缺标准 `Blob(ArrayBuffer)` 与 WebWorker，`useGLTF`/Draco/KTX2 极易报错崩溃 | **零 Polyfill 满血支持**：原生支持 `GLTFLoader`、WebWorker `DRACOLoader` 与 `KTX2Loader` GPU 压缩纹理 | 原生 C++ 支持 `.glb` 与骨骼动画，但自定义资产流不如 Three 灵活 | 引擎编辑器原生导入（需走 AssetBundle / `.pck` 打包流） |
| **自定义 Shader（胶片显影/多氛围混合）** | 支持运行时 GLSL 字符串（`ShaderMaterial`），但缺参数边界检查，写错易触发原生闪退 | **完全支持标准 WebGL2 GLSL 3.00 ES**（热更新即时生效，报错仅在控制台提示不闪退） | **高门槛**：不支持运行时 GLSL，必须用桌面 `matc` 离线编译 `.filamat` 且严格锁版本 | Unity ShaderLab / HLSL 或 Godot Shader（需编辑器重新导出） |
| **翻开 3D 日记本直接打字输入（核心诉求）** | **极难**：无 DOM / `CSS3DRenderer`，无法在 3D 透视斜面上挂原生多行输入框与光标选区 | **杀手级优势**：直接用 `@react-three/drei` `<Html transform>` 在 3D 书页上贴合真实 `<textarea>`，完美支持输入法与手写体排版 | **极难**：纯 C++ 3D 视图无富文本输入能力，只能退化为 2D 浮层遮挡 3D 书页 | 极难与 RN 输入法/路由协同，3D 空间中文多行文本编辑体验生硬 |
| **Expo Web 双端代码复用** | 需区分 `/native` 与 Web 导入路径及资产加载分支 | **100% 零成本复用**（`'use dom'` 在 Web 端自动编译为普通 React 组件，无 iframe/WebView 嵌套） | **不支持 Web**（必须为 Web 端另写一套 Three.js 实现） | **不支持轻量同构**（Unity WebGL 包体数十 MB 且初始化极慢） |
| **Windows Gradle 构建复杂度** | 低（纯 Expo 官方 `expo-gl` Autolinking） | **极低**（仅标准 `react-native-webview` / `@expo/dom-webview` Autolinking，无 C++ 编译痛点） | 中高（含 Filament + Bullet3 C++ 静态库及 `matc` 离线构建脚本） | **极高**（需同时维护 Unity/Godot 编辑器工程导出 `unityLibrary` 再嵌入 Gradle） |
| **Android `arm64-v8a` APK 增量** | `~0.5 – 1.2 MB` | **`~0.1 – 0.3 MB`**（直接复用系统内置 WebView 内核） | `~4 – 6 MB`（单 `arm64-v8a` ABI；全架构通用包可达 `30MB+`） | **`~45 – 120 MB`**（含引擎运行时、`libil2cpp.so` / `libgodot.so`） |
| **运行时内存开销** | 中（JS 堆持有几何体 + GL 纹理） | 中（独立 WebView 渲染进程约 `+60 – 100 MB`，退出 `/room` 路由即完整释放） | **最优**（C++ 堆管理几何与 PBR 材质，独立渲染线程） | 高（常驻引擎堆 `+120 – 250 MB`，频繁进出页面易触发 Android OOM） |

---

### 2.2 各方案一级文档核查与底层细节剖析

#### 方案一：`expo-gl` + `three` + `@react-three/fiber` v9 (`@react-three/fiber/native`)

- **一级信源**：
  - Expo 官方文档：[`GLView` (`expo-gl`) SDK Reference](https://docs.expo.dev/versions/latest/sdk/gl-view/)
  - React Three Fiber 官方文档：[Installation (React Native)](https://r3f.docs.pmnd.rs/getting-started/installation) 与 [v9 Migration Guide (React 19)](https://r3f.docs.pmnd.rs/tutorials/v9-migration-guide)
  - 历史仓库状态：[`github.com/expo/expo-three`](https://github.com/expo/expo-three)（已基本停止跟随新版 Three.js 与现代 Expo SDK 维护，官方与社区均已转向 `@react-three/fiber/native`）
- **工作原理**：
  - `expo-gl` 通过 JSI 在 Hermes 引擎中注入 C++ 编写的 `WebGLRenderingContext` / `WebGL2RenderingContext` 绑定（`EXGL`），将 JS 侧的 Three.js GL 指令转发至原生 OpenGL ES 3.0 上下文。
  - `@react-three/fiber` **v9** 专门对齐了 **React 19**（R3F v8 仅支持 React 18），在 React Native 下需从 `@react-three/fiber/native` 与 `@react-three/drei/native` 导入。
- **关键工程隐患（均经官方文档确认）**：
  1. **GLTF / 压缩纹理加载断层**：Three.js 标准 `GLTFLoader` 强依赖浏览器 `Blob([arrayBuffer])`、`URL.createObjectURL` 与 `ImageBitmap` 解码内嵌纹理。在 React Native Hermes 运行时中经常抛出 `Creating blobs from 'ArrayBuffer' and 'ArrayBufferView' are not supported` 或 `THREE.GLTFLoader: Couldn't load texture`；同时 Hermes 不具备浏览器标准 WebWorker 环境，导致 `DRACOLoader` 与 `KTX2Loader`（WASM 多线程解码）无法开箱工作，只能被迫加载未压缩的庞大原始纹理与网格。
  2. **`GLView` 原生安全检查缺失**：Expo `GLView` 官方文档明确警告——出于性能考量，`expo-gl` 的底层 WebGL 绑定**不做参数类型与数组越界检查（No argument type or bounds checking）**，任何异常参数都会绕过 JS Error Boundary 直接导致原生进程 Crash（闪退）。同时 Three.js 无法运行在 Reanimated Worklet 线程中，整套场景树更新与矩阵计算仍在 Hermes 主 JS 线程执行。
  3. **无法实现真 3D 书页排版输入**：由于不在 DOM 环境中，`CSS3DRenderer` 与 Drei `<Html>` 完全不可用。当用户翻开 3D 日记本要在右页写字时，要么只能弹出一个生硬的原生 2D Modal 盖住 3D 书本（破坏具身沉浸感），要么只能用隐藏 `<TextInput>` 每敲一个字重绘离屏 2D Canvas 贴图——后者在中文拼音候选词（IME Composition）、多行光标定位、长按选区复制与高刷滚动上几乎不可用。

#### 方案二（核心推荐）：Expo DOM Components (`'use dom'`) + 标准 Web `three` (WebGL2) + `@react-three/fiber` v9

- **一级信源**：
  - Expo 官方指南：[Using React DOM in Expo native apps (`'use dom'`)](https://docs.expo.dev/guides/dom-components/)
  - Expo WebView 文档：[`react-native-webview` in Expo](https://docs.expo.dev/versions/latest/sdk/webview/)
  - Three.js WebGL2 迁移说明：[Three.js Migration Guide (`r163+` WebGL2 requirement)](https://github.com/mrdoob/three.js/wiki/Migration-Guide)
  - Drei `<Html>` 官方文档：[`@react-three/drei` Html (`transform`, `distanceFactor`, `occlude`)](https://drei.docs.pmnd.rs/misc/html)
  - Three.js `CSS3DRenderer` 文档：[Three.js `CSS3DRenderer`](https://threejs.org/docs/#examples/en/renderers/CSS3DRenderer)
- **工作原理**：
  - 在任意组件文件首行声明 `'use dom';`，Expo Metro Bundler 会自动将该组件及其子树按标准 Web 目标（`react-dom@19.3.0`）独立打包为本地离线静态资产，在移动端通过 `@expo/dom-webview` / `react-native-webview` 宿主渲染，在 Expo Web 端则零桥接直接作为原生 DOM 组件挂载。
  - **硬件加速 WebGL2 底座**：Three.js 自 `r163` 起正式移除 WebGL1 并全面基于 WebGL2。在移动端，iOS 自 **iOS 15.0+** 的 `WKWebView`（底层经 Apple ANGLE 转译至 Metal）、Android 自 Chromium 58+ 的 **Android System WebView**（独立随系统更新，底层直通 OpenGL ES 3.0 / Vulkan）均完整支持硬件加速 `webgl2` 上下文，且运行在**独立的浏览器渲染与 GPU 合成线程**，完全不阻塞外层 React Native 的 JS 线程与导航动画。
- **为什么它精准击中 TimeMate 的全部高阶需求**：
  1. **100% 满血 Three.js 生态零魔改**：`GLTFLoader`、WebWorker 加速的 `DRACOLoader`（网格体积缩减 `70%–85%`）、`KTX2Loader`（BasisU GPU 压缩纹理，显存占用直降 `75%`）以及任意自定义 GLSL 3.00 ES 着色器（胶片负片显影 Shader、暖灯光晕后处理）全部零 Polyfill 原生运行。
  2. **CSS3D / `<Html transform>` 实现“在翻开的 3D 书页上直接写字”**：
     - 借助 `@react-three/drei` 的 `<Html transform distanceFactor={...} occlude>`（底层基于 CSS `matrix3d` 透视矩阵同步 `PerspectiveCamera` 投影），可以将真实的 HTML 纸页排版容器与 `<textarea>` 直接绑定在 3D 日记本右侧书页骨骼节点上！
     - 书页微倾时，文字、信纸横线、日期戳与闪烁光标均具备完美匹配的 3D 透视畸变，同时天然继承移动端 WebView 完整的中文输入法（IME 候选词跟随）、软键盘避让、光标拖拽选区与流畅滚动。
  3. **类型安全的双向异步桥接（Props & Async Actions）**：
     - **Native → DOM（下行序列化 Props）**：将房间同步状态（`atmosphere`、伴侣同在态 `isPartnerPresent`、已挂墙拍立得列表 `prints`、胶片卷 `filmRolls`）直接作为普通 React Props 传入 DOM 组件。
     - **DOM → Native（上行 `async` 函数 Props）**：Expo `'use dom'` 原生支持将外层 React Native 的 `async` 函数作为顶层 Props 传入 Web 环境并获取返回值——例如在 3D 房间内点击台灯、翻页触发触觉震动、保存写好的日记或切换白噪音时，直接 `await onTriggerHaptic('light')`、`await onSaveDiaryEntry(payload)` 或 `await onLampResonanceTap()`，无缝调用原生层的 `expo-audio`、WebSocket 与后端 REST API。
  4. **极小包体增量与清晰的生命周期边界**：
     - 复用操作系统自带 WebView，Android `arm64-v8a` APK 本身几乎无引擎二进制膨胀（仅增加标准 `react-native-webview` 原生壳约 `0.2 MB`）。
     - 仅在用户进入 `/room` 全屏路由时挂载 `<ImmersiveRoomDOM dom={{ scrollEnabled: false, bounces: false, overScrollMode: 'never' }} />`，离开 `/room` 返回卡片首页时 WebView 实例整体销毁，WebGL 显存与渲染进程内存 100% 归还系统，杜绝后台耗电。
- **需要注意的工程边界与规避策略**：
  - **本地 `.glb` / `.ktx2` 资产寻址**：根据 Expo DOM 组件规范，本地 3D 模型与贴图应通过 `require('./assets/room.glb')` 引入，或放置在 `public/room/` 下配合 `${process.env.EXPO_BASE_URL}` 访问，确保离线打包进 APK 后在 `file://` / 本地静态源下无需联网即可秒开。
  - **低端机 WebGL2 兜底检测**：初始化 `<Canvas>` 前执行一次 `!!document.createElement('canvas').getContext('webgl2')` 检测，极端老旧或禁用 GPU 驱动的模拟器可优雅回退提示。

#### 方案三：`react-native-filament`（Margelo / Google Filament C++）

- **一级信源**：
  - 官方文档站点：[React Native Filament Documentation](https://margelo.github.io/react-native-filament/) 及 [Getting Started](https://margelo.github.io/react-native-filament/docs/guides/getting-started)
  - 开源仓库：[`github.com/margelo/react-native-filament`](https://github.com/margelo/react-native-filament)
  - Google Filament 材质编译器规范：[Filament Materials Guide (`matc` & `.filamat`)](https://google.github.io/filament/Materials.html)
- **技术优势**：
  - 直接通过 JSI 与 `react-native-worklets-core` 绑定 Google C++ Filament 引擎（iOS Metal / Android Vulkan & OpenGL ES）及 `bullet3` 物理引擎，支持 React Native New Architecture，具备纯正的原生 PBR 光照与 `<Animator />` `.glb` 骨骼/刚体动画能力，单 `arm64-v8a` 架构下载体积增量约 `~4 MB`（全 ABI 通用包约 `20–30 MB+`）。
- **为何不作为 TimeMate 首选**：
  1. **离线 `.filamat` 编译链锁死迭代效率**：Google Filament 严禁在移动端运行时直接编译原始 GLSL 字符串。任何自定义材质（例如“胶片靠近暖灯由橙色负片平滑显影为正片”的颗粒过渡 Shader，或多套烘焙光照贴图平滑混合 Shader）都必须写成 Filament 专属 `.mat` 语法，并在开发机上调用**版本号与 `react-native-filament` 内置 C++ 库字节级严格一致**的桌面命令行工具 `matc` 预编译为 `.filamat` 二进制资产；一旦升级库版本，旧 `.filamat` 会直接加载失败或触发原生崩溃。
  2. **不支持 3D 书页富文本输入与 Expo Web**：无法将原生输入框做 3D 透视贴合到翻开的日记本纸面上，且不支持 Expo Web 端（TimeMate 需兼顾 APK 与 Web 端验证）。

#### 方案四：内嵌完整游戏引擎（`@azesmway/react-native-unity` / `@borndotcom/react-native-godot`）

- **一级信源**：
  - React Native Unity 仓库：[`github.com/azesmway/react-native-unity`](https://github.com/azesmway/react-native-unity)
  - Unity 官方内嵌库文档：[Unity as a Library (`unityLibrary` / `UnityFramework`)](https://docs.unity3d.com/Manual/UnityasaLibrary.html)
  - React Native Godot 仓库（Born & Migeran）：[`github.com/borndotcom/react-native-godot`](https://github.com/borndotcom/react-native-godot)
- **行业边界厘清**：
  - 第一部分调研的《The Room》、《Dustbunny》、《恋与深空》、《Assemble with Care》之所以使用 Unity，是因为它们**整款产品 100% 是独立游戏（纯 Unity 工程启动）**，不存在外层宿主 App。
  - 而在已经拥有完整业务路由、实时聊天、语音录制与状态卡片的 **Expo 58 / React Native 0.88 应用内部**以 `Unity as a Library` 或 `libgodot` 方式内嵌重型引擎，会引入严重工程反模式：
    1. **包体暴涨**：即便是一个空白 3D 房间，打包 `unityLibrary`（含 `libunity.so`、`libil2cpp.so`、Mono/IL2CPP 元数据）也会让 `arm64-v8a` APK 激增 **`50–100+ MB`**；`libgodot` 原生库同样带来数十 MB 体积负担且二进制包不随 npm 分发，需额外维护外部拉取脚本。
    2. **双工具链割裂与 Windows 构建脆弱性**：每次微调一句相机参数或交互逻辑，都必须在数 GB 的 Unity Editor 中重新 Export Android 工程，再与 Expo Prebuild 生成的 Gradle / NDK / Kotlin 版本对齐，极易发生 Gradle 依赖冲突。
    3. **生命周期与层级冲突**：Android `UnityPlayer` 底层基于重量级 `SurfaceView` / `FrameLayout`，冷启动初始化耗时 `1.5–3s`，与 React Native 软键盘（`react-native-keyboard-controller`）、悬浮 HUD 层级及路由进出卸载存在长期的生命周期闪烁与 OOM 隐患，且彻底丧失 Web 同构能力。

---

## 第三部分：3D 资产规格、竖屏镜头数学与多步器物动画工程管线

基于推荐的 **方案二（Expo `'use dom'` + Three.js WebGL2 + R3F v9）**，以下给出可直接落地的资产制作、竖屏取景与多步动画实施方案。

### 3.1 竖屏 `9:16` 相机视场角（FOV）数学与多机位图谱设计

- **一级信源**：
  - Three.js 官方文档：[`THREE.PerspectiveCamera(fov, aspect, near, far)`](https://threejs.org/docs/#api/en/cameras/PerspectiveCamera)
- **关键几何事实**：
  - 在 Three.js 中，`PerspectiveCamera` 的第一个参数 `fov` **默认就是垂直视场角（Vertical FOV，单位：度）**，水平视场角 $\text{hFOV}$ 由屏幕宽高比 $\text{aspect} = \frac{W}{H}$ 自动推导：
    $$\text{hFOV} = 2 \arctan\left(\tan\left(\frac{\text{vFOV}}{2}\right) \cdot \text{aspect}\right)$$
  - 在标准 `9:16` 竖屏手机（$\text{aspect} = 0.5625$）上：
    - 若取 **$\text{vFOV} = 52^\circ$**（等效全画幅相机约 `26mm–28mm` 经典人文广角定焦镜头的纵向透视，无边缘鱼眼拉伸畸变），单帧静态水平可视角为 $\text{hFOV} \approx 31.1^\circ$；
    - 配合单指左右轻扫 **偏航角（Yaw `±32°`）** 与上下轻扫 **俯仰角（Pitch `-16° ~ +14°`）**，用户在单个机位即可自然环顾总宽约 **$95^\circ$** 的室内扇面，既有电影级纵向纵深感，又绝不产生广角桶形眩晕！
- **全屋 5 节点机位状态机（Room Camera Graph）**：
  - 房间建模为 `3.4m (宽) × 3.0m (深) × 2.8m (高)` 的紧凑温馨木质书房，围绕用户第一人称站立/落座动线设置 **5 个黄金竖屏机位**：
    1. **`STATION_MAIN_DESK`（主视点：窗前暖灯书桌）**：纵向同框呈现「上方复古木格窗夜雨/晨光 → 中部黄铜琥珀台灯与胶片暗盒 → 下方胡桃木桌面」，可左右环顾看到左侧晾片墙与右侧书架并点击切换机位。
    2. **`STATION_BOOKSHELF`（右侧：深木书架）**：正对书架中上层，纵向展示多层藏书背脊、日记本专属槽位与麦麦木质小摆件。
    3. **`STATION_DESK_WRITE`（桌面俯视特写：摊开日记本）**：相机俯仰角约 `-58°` 对准桌面摊开的日记本。**关键构图设计**：书页精准落在 `9:16` 屏幕的**上半区（`y: 12% – 52%`）**，当移动端软键盘从屏幕下半区（`y: 55% – 100%`）升起时，无需任何生硬重排，整页信纸依然完整呈现在软键盘正上方！
    4. **`STATION_DARKROOM_WALL`（左侧：暗房晾片照片墙）**：将原本横向单排的晾片绳改为**竖屏友好的双层/三层错落麻绳（Z 字形纵向陈列）**，3×4 或 3×5 张拍立得自然铺满竖屏视野，点击任意一张推近至单张特写并支持 180° 翻转看背面手记。
    5. **`STATION_WINDOW_VINYL`（窗台角：复古黑胶与窗景）**：近景聚焦唱针缓缓划过旋转黑胶唱片，背景纵深透过玻璃窗展现雨滴滑落或星月微光。

### 3.2 房间壳体（`< 15k` 三角面）烘焙光影与模块化 `.glb` 资产规格

- **一级信源**：
  - Three.js 加载器文档：[`GLTFLoader`](https://threejs.org/docs/#examples/en/loaders/GLTFLoader)、[`DRACOLoader`](https://threejs.org/docs/#examples/en/loaders/DRACOLoader)、[`KTX2Loader`](https://threejs.org/docs/#examples/en/loaders/KTX2Loader)、[`ShaderMaterial`](https://threejs.org/docs/#api/en/materials/ShaderMaterial)
  - glTF 压缩管线文档：[glTF-Transform CLI (`@gltf-transform/cli`)](https://gltf-transform.dev/) 与 [`zeux/meshoptimizer`](https://github.com/zeux/meshoptimizer)
- **动静分离资产拆包策略（总包体控制在 `< 5 MB`）**：
  1. **`room_shell.glb`（静态硬装壳体，`8,000 – 15,000` Tris，Draw Calls `< 8`）**：
     - 包含地板、四面木墙、木格窗框、书桌主体、书架框架与不可动装饰书群，在 Blender 中按材质合并网格并展好无重叠的第二套光照 UV（`UVMap_Lightmap`）。
     - **多氛围烘焙贴图平滑混合（Multi-Atmosphere Lightmap Blending）**：在 Blender Cycles 中固定几何体，分别烘焙 `morning_glow`、`sunny_afternoon`、`sunset_blush`、`warm_lamp`、`rainy_night` 的 `2048×2048` 光照贴图并压缩为 **KTX2 / WebP**（单张仅 `250–450 KB`）。在自定义 `ShaderMaterial` 中通过 `mix(texCurrent, texTarget, uTransitionProgress)` 做 600ms 丝滑过渡，并在片元中叠加 **1 盏位于台灯灯芯的世界坐标动态点光源（`THREE.PointLight`，色值 `#DDA15E`）**，实时响应台灯开关与双人同在的 `Warm Lamp Resonance` 呼吸波纹。
  2. **独立可交互英雄器物（Hero Interactive Props，每个 `500 – 2,500` Tris）**：
     - `prop_diary_book.glb`（带骨骼绑定的硬壳日记本 + 钢笔）
     - `prop_film_canister.glb`（复古 35mm 胶片暗盒 + 可拉出齿孔胶片条网格）
     - `prop_polaroid_clip.glb`（细麻绳 + 带铰链轴心的木夹与双面拍立得相纸网格，通过 `InstancedMesh` 或轻量克隆复用 12–18 张）
     - `prop_vinyl_player.glb`（唱盘旋转轴 + 唱臂摆动轴）與 `prop_maimai_figurine.glb`（麦麦摆件微晃弹簧锚点）。
     - 在 Blender 中预先放置命名规范的空物体挂点（Empty Sockets）：`Socket_Shelf_DiarySlot`、`Socket_Desk_DiarySpot`、`Socket_Lamp_DevelopZone`、`Socket_Wall_Clip_01..15`，导出到 glTF 后在 Three.js 中直接通过 `scene.getObjectByName(...)` 获取精确世界坐标与朝向，彻底告别手写硬编码魔数坐标。

### 3.3 多步具身写日记与暗房器物动画实现架构（零悬浮圆点）

- **一级信源**：
  - Three.js 动画系统文档：[`AnimationMixer`](https://threejs.org/docs/#api/en/animation/AnimationMixer)、[`AnimationAction`](https://threejs.org/docs/#api/en/animation/AnimationAction)、[`Raycaster`](https://threejs.org/docs/#api/en/core/Raycaster)
- **为什么必须采用“程序化样条位移 + 骨骼关键帧形变”混合架构（Hybrid Animation Pipeline）**：
  - 若把「从书架抽出 → 放到书桌 → 翻开」全部在 Blender 里烘焙成一条死的世界坐标骨骼动画，一旦调整书桌/书架相对位置或针对不同手机微调特写角度，整条动画就必须返工重导，且无法响应用户手势中途拖拽。
  - **最佳实践三层解耦**：
    1. **第一层（空间搬运轨迹 —— 程序化三维样条 + 四元数插值）**：
       - 书本根节点的空间移动由前端状态机驱动，基于起点 `Socket_Shelf_DiarySlot`、中继控制点（胸前捧书弧线高点）与终点 `Socket_Desk_DiarySpot` 构造 `THREE.CatmullRomCurve3` 三维平滑曲线，旋转采用 `Quaternion.slerpQuaternions(qShelf, qDesk, easeInOutCubic(t))`。
    2. **第二层（器物自身精密机构 —— GLB 骨骼关键帧 `AnimationMixer`）**：
       - 在 `prop_diary_book.glb` 内部绑定简洁骨架：`Root` → `Spine_Bone` → `FrontCover_Bone`（硬壳前封，`0° → -176°` 开合）+ `BackCover_Bone` + `PageFlip_Bone_Chain`（3–4 节骨骼驱动单张纸页微卷翻页弧度）。
       - 打开封面播放 `actionCoverOpen.reset().setLoop(THREE.LoopOnce, 1); actionCoverOpen.clampWhenFinished = true; actionCoverOpen.timeScale = 1; actionCoverOpen.play()`；合上书本直接复用同一条剪辑反向播放（`actionCoverOpen.paused = false; actionCoverOpen.timeScale = -1;`），保证开合轨迹像素级严丝合缝！
    3. **第三层（纸面真实书写 —— Drei `<Html transform>` 3D 纸页挂载）**：
       - 当状态机进入 `WRITING_ACTIVE` 且封面完全摊平后，挂载在右页骨骼节点（向法线方向微抬 `+0.002m` 防 Z-Fighting）上的 `<Html transform distanceFactor={1.2}>` 渐显（`opacity: 0 -> 1`），用户在带暖光阴影肌理的纸面上直接输入文字；点击书本边缘或顶部收起手势后，先将刚写下的文字渲染固化到书页 Canvas 贴图以保留合书瞬间的真实字迹，随后无缝衔接「合上封面 → 沿逆向样条弧线捧回书架 → 滑入书槽并伴随木质轻响」。

- **完整六步写日记状态机时序（端到端约 `1.8s` 进入书写，零拖沓感）**：

| 状态阶段 | 触发手势（无 UI 圆点） | 3D 器物动作 | 相机协同动作 | 触觉与音效反馈 |
| :--- | :--- | :--- | :--- | :--- |
| `1. IDLE_ON_SHELF` | 在书架机位点击日记本书脊，或向下外拉手势 | 书脊轻微高光呼吸（仅在手指按住/靠近时柔和提亮材质 `emissiveIntensity`） | 保持 `STATION_BOOKSHELF` | 轻触木质反馈 |
| `2. PULL_FROM_SHELF` (`0.35s`) | 触发抽出 | 沿书架槽位局部 `+Z` 轴抽出 `18cm` 并微微下倾，旁边藏书微倾依靠 | 镜头微退 `8cm` 预留捧书视野 | 纸张与木隔板摩擦声 + `light` Haptic |
| `3. CARRY_TO_DESK` (`0.65s`) | 自动衔接平滑过渡 | 沿 `CatmullRomCurve3` 弧线从书架捧至书桌中央平放，钢笔从笔搁滚落就位 | 相机同步沿样条平滑旋转并俯仰推进至 `STATION_DESK_WRITE` | 硬壳书底落桌沉稳微响 + `medium` Haptic |
| `4. OPEN_COVER` (`0.45s`) | 自动衔接（或单指左滑封面） | `AnimationMixer` 播放 `CoverOpen`（封面掀开、书页自然微拱摊平） | 微距定格于屏幕上半区安全视口 | 纸页舒展沙沙声 |
| `5. WRITING_ACTIVE` | 点击纸面唤起输入法 / 左右划动纸角翻看旧篇 | `<Html transform>` 透视 `<textarea>` 激活书写；左右轻扫纸页播放 `PageTurn` 骨骼动画 | 键盘升起时保持书页在屏幕上半区完整可见 | 落笔轻柔沙沙白噪音（可选） |
| `6. CLOSE_AND_SHELVE` (`0.95s`) | 点击保存并向上推书（或点击合上书角） | 文字固化上纸 → `CoverOpen` 倒放合拢 → 沿逆样条飞回书架并推入原槽位 | 相机平滑退回 `STATION_BOOKSHELF` 或 `STATION_MAIN_DESK` | 合书闷响 + 归位轻叩声 + `success` Haptic |

- **暗房胶片与晾片墙三大核心器物 Shader / 物理要点**：
  1. **胶片暗盒拖拽拉片**：手指沿胶片出口方向横向拖拽时，实时更新胶片条带网格的骨骼展开进度（或弧形平面 UV 偏移），每拉过一格 `35mm` 齿孔帧触发一次极细微的齿轮棘轮震动（`selectionAsync`）。
  2. **举灯负片转正片实时 GLSL Shader**：取代原先 2D 双图交叉透明度方案，在 3D 胶片帧平面上使用自定义 `ShaderMaterial`：传入暖灯灯芯世界坐标 `uLampPos`，片元着色器实时计算胶片各像素到灯芯的三维距离 $d = \|\text{vWorldPos} - \text{uLampPos}\|$ 与透光背照角度，结合柏林噪声（Simplex Noise）模拟卤化银显影边缘扩散，将橙色色罩负片平滑反相还原为正片色彩，并叠加琥珀灯芯透射背光（Subsurface Backlight Glow）！
  3. **木夹晾片墙微摆与 3D 翻转**：每张挂墙拍立得以木夹咬合点 `Empty_ClipPivot` 为局部原点，施加一个二阶简谐阻尼摆方程 $\ddot{\theta} + 2\zeta\omega_0\dot{\theta} + \omega_0^2\theta = F_{\text{touch/breeze}}$。手指划过晾片绳时一排照片如风铃般依次微晃；点击单张照片时相机推近，照片脱离麻绳平移至近景中央，支持单指左右拖拽绕 Y 轴 `0° ↔ 180°` 3D 翻转查看背面手写体日期、心情印章与留言。

---

### 3.4 无专职 3D 建模师团队的“AI 3D 生成 + Blender 标准化精修”实操管线

- **一级信源**：
  - 腾讯混元开源仓库：[`github.com/Tencent-Hunyuan/Hunyuan3D-2`](https://github.com/Tencent-Hunyuan/Hunyuan3D-2)
  - Meshy 官方文档：[Meshy Documentation](https://docs.meshy.ai/)
  - Tripo3D 官方文档：[Tripo3D Platform & Studio](https://www.tripo3d.ai/)
  - Hyper3D Rodin 官方站点：[Hyper3D Rodin](https://hyper3d.ai/)

#### 核心分工铁律：**“硬装壳体纯手建，独立器物 AI 产 + Blender 拓扑烘焙”**

1. **绝不用 AI 3D 直接生成整间屋子（Room Shell）**：
   - AI 3D 扩散/SDF 模型生成的室内大空间普遍存在墙面不垂直、窗框粘连、内部法线翻转、面数高达数十万三角面且 UV 碎片化等问题，无法用于 Cycles 光照贴图烘焙。
   - **正确做法**：书房的四面墙、木地板、复古木格窗框、书桌平板与书架隔板全是标准横平竖直的硬表面几何体，由工程师或设计师在 Blender 中用基础立方体挤压（Box Modeling）仅需 **2–3 小时** 即可建出面数 `< 5,000` Tris、法线笔直、UV 干净完美的房间壳体。
2. **用 AI 3D 工具高效生成独立小摆件（Hero & Decorative Props）**：
   - 针对造型有弧度、手工雕刻耗时的独立物件——如**复古黄铜琥珀台灯、麦麦圆润木雕摆件、35mm 复古胶片暗盒、复古黑胶唱机、陶瓷马克杯、窗台绿植盆栽、复古木夹**——非常适合通过“先用 Google Flow / Midjourney 生成白底单物体三视图或 45° 干净设定图，再喂给 Image-to-3D 工具生成 `.glb`”的管线产出：
     - **Hyper3D Rodin / Hunyuan3D-2**：几何轮廓还原度与硬表面结构对齐极佳（Hunyuan3D-2 开源可本地/云端可控运行，无版权黑盒顾虑）；
     - **Meshy / Tripo3D**：内置一键低模重拓扑（Smart Remesh / Low-Poly Quad/Tri 导出）与 PBR 贴图拆分，原型验证速度最快。
3. **Blender 五步入库标准化 SOP（单件器物耗时约 `15–25 分钟`）**：
   - **Step 1（导入与减面重拓扑）**：将 AI 导出的高模 `.glb` 导入 Blender，使用 `QuadriFlow Remesh` 或 `Decimate (Collapse)` 将静态摆件面数压至 `500 – 2,000` Tris，删除底面/内部不可见面。
   - **Step 2（UV 重展与细节烘焙）**：对低模执行 `Smart UV Project (Island Margin = 0.02)`，利用 Blender Cycles `Bake (Selected to Active)` 将 AI 原模的色彩（Diffuse/Albedo）与凹凸细节（Normal/Roughness）烘焙到一张干净的 `1024×1024` 贴图上，彻底消除 AI 原始碎片化 UV。
   - **Step 3（轴心归位与铰链绑定）**：执行 `Ctrl + A -> All Transforms` 清零缩放旋转；对需要多步交互的器物（如日记本硬壳封面、木夹开口、黑胶唱臂），将骨骼轴心精准对齐到物理转轴边缘（注意：**日记本务必手工建模或精修为平整书壳+独立书页层**，确保 `<Html transform>` 贴合面绝对平坦）。
   - **Step 4（烘焙全屋静态光照）**：将所有静态摆件摆入房间壳体，打好窗外天光与桌面暖灯光照，统一烘焙房间 Lightmap。
   - **Step 5（CLI 自动压缩入库）**：通过命令行一键执行优化：
     ```bash
     npx @gltf-transform/cli optimize input.glb output.glb --compress meshopt --texture-compress webp
     ```
     产出体积仅数百 KB、移动端 60fps 秒开的最终生产级 `.glb` 资产。

---

## 第四部分：针对 TimeMate 的分阶段落地建议

1. **架构选型定案**：采用 **Expo DOM Components (`'use dom'`) + `three` (WebGL2) + `@react-three/fiber` v9 + `@react-three/drei`** 构建 `apps/mobile/src/room/RoomScene3D.tsx`，外层保留原生极简返回/同在微光状态栏并复用现有 `expo-audio` 白噪音、WebSocket 同在同步与后端 `/api/v1/room/...` 接口（后端表结构 `couple_room_states` 与 `room_darkroom_prints` **100% 无需推翻，完全复用**）。
2. **灰盒原型先行（Greybox First，1–2 天验证手感）**：在正式精修纹理与烘焙贴图前，先用简单木色几何体在 Blender 搭出 `3.4m × 3.0m` 书房灰盒与带骨骼的 `prop_diary_book.glb`，在真机竖屏（`vFOV = 52°`）上跑通 **5 机位切换、弹性环顾阻尼、六步抽书-开合-`<Html transform>` 纸面打字闭环、以及胶片举灯实时显影 Shader**，手感确认后再套入 Cycles 烘焙贴图与 AI 精修摆件。

---

## 一级参考信源汇总（Primary Source Index）

### Expo / React Native / Three.js / Filament / 游戏引擎官方文档
1. Expo Docs — *Using React DOM in Expo native apps (`'use dom'`)*: https://docs.expo.dev/guides/dom-components/
2. Expo Docs — *`GLView` (`expo-gl`) SDK Reference & Limitations*: https://docs.expo.dev/versions/latest/sdk/gl-view/
3. Expo Docs — *`react-native-webview` SDK Reference*: https://docs.expo.dev/versions/latest/sdk/webview/
4. React Three Fiber Docs — *Installation (Web & React Native)*: https://r3f.docs.pmnd.rs/getting-started/installation
5. React Three Fiber Docs — *v9 Migration Guide (React 19 Support)*: https://r3f.docs.pmnd.rs/tutorials/v9-migration-guide
6. React Three Fiber Docs — *Scaling Performance (`dpr`, On-Demand Rendering)*: https://r3f.docs.pmnd.rs/advanced/scaling-performance
7. Poimandres Drei Docs — *`<Html />` (`transform`, `distanceFactor`, `occlude`)*: https://drei.docs.pmnd.rs/misc/html
8. Three.js Docs — *`PerspectiveCamera` (Vertical FOV)*: https://threejs.org/docs/#api/en/cameras/PerspectiveCamera
9. Three.js Docs — *`AnimationMixer`*: https://threejs.org/docs/#api/en/animation/AnimationMixer
10. Three.js Docs — *`AnimationAction`*: https://threejs.org/docs/#api/en/animation/AnimationAction
11. Three.js Docs — *`GLTFLoader` / `DRACOLoader` / `KTX2Loader`*: https://threejs.org/docs/#examples/en/loaders/GLTFLoader / https://threejs.org/docs/#examples/en/loaders/DRACOLoader / https://threejs.org/docs/#examples/en/loaders/KTX2Loader
12. Three.js Docs — *`CSS3DRenderer`*: https://threejs.org/docs/#examples/en/renderers/CSS3DRenderer
13. Three.js Wiki — *Migration Guide (`r163` WebGL1 Removal / WebGL2 Requirement)*: https://github.com/mrdoob/three.js/wiki/Migration-Guide
14. Margelo — *`react-native-filament` Official Documentation*: https://margelo.github.io/react-native-filament/
15. Google Filament — *Filament Materials Guide (`matc` & `.filamat`)*: https://google.github.io/filament/Materials.html
16. Unity Manual — *Unity as a Library (`unityLibrary` / `UnityFramework`)*: https://docs.unity3d.com/Manual/UnityasaLibrary.html
17. GitHub — *`@azesmway/react-native-unity`*: https://github.com/azesmway/react-native-unity
18. GitHub — *`@borndotcom/react-native-godot`*: https://github.com/borndotcom/react-native-godot

### 标杆 3D 房间产品、GDC 演讲与 3D 资产管线一级信源
19. GDC Vault — Barry Meade (Fireproof Games), *Making The Room: How We Got There and What We've Learned* (GDC Europe 2014): https://www.gdcvault.com/play/1020776/Making-The-Room-How-We
20. Fireproof Games — *The Room Official Page*: https://www.fireproofgames.com/games/the-room
21. Blue Brain Games — *The House of Da Vinci Official Page*: https://www.bluebraingames.com/the-house-of-da-vinci/
22. Antientropic — *Dustbunny: Emotions to Plants Official Site*: https://www.dustbunnygame.com/
23. Papergames / Infold Games — *《恋与深空》(Love and Deepspace) Official*: https://deepspace.papegames.cn/ / https://loveanddeepspace.infoldgames.com/
24. Metadream — *Bondee Official Site*: https://www.bondee.com/
25. Popcannibal — *Kind Words & Kind Words 2 Official Pages*: https://popcannibal.com/kindwords/ / https://popcannibal.com/kindwords2/
26. ustwo games — *Assemble with Care Official Page*: https://www.assemblegame.com/
27. Bruno Simon — *My Room in 3D* (Live Demo & Open-Source Repo): https://my-room-in-3d.vercel.app/ / https://github.com/brunosimon/my-room-in-3d
28. Tencent Hunyuan — *`Hunyuan3D-2` Open-Source Repository*: https://github.com/Tencent-Hunyuan/Hunyuan3D-2
29. glTF-Transform — *`@gltf-transform/cli` Optimization Suite*: https://gltf-transform.dev/
