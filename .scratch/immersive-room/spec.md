# TimeMate — 沉浸房间（Immersive Room）与电子胶片暗房设计规格

Status: ready-for-agent
Date: 2026-11-26
Related ADRs: `ADR-0006`, `ADR-0010`, `ADR-0016`, `ADR-0017`, `ADR-0018`, `ADR-0021`
Related Glossary Terms: `Immersive Room`, `Explore`, `Film Roll`, `Darkroom Photo Wall`, `Warm Lamp Resonance`, `Common Memories`, `Status Card`, `Couple Unlinking`

---

## 1. 产品定位与防冗余边界（`/grill-with-docs` Q1–Q15 共识）

1. **核心定位**：`Immersive Room`（沉浸房间）是面向 `Couple` 的「深夜暖灯书房」共享空间化情感主页，与未来的 `Relationship Sandbox`（关系沙盘）保持明确领域隔离。
2. **入口与导航**：
   - 保留现有卡片式首页（`Home`）作为高效轻量视图；
   - 双入口进入全屏 `/room`（无底部 TabBar 遮挡）：
     1. 首页右上角已预留的 `沉浸房间` 胶囊入口；
     2. `Explore`（探索页）新增 `沉浸房间` 卡片入口。
   - 房间内保留极简悬浮 HUD：左上角 `返回`，右上角 `同在微光指示` + `去聊天` 快捷按钮。
3. **防冗余裁决**：
   - **砍掉桌面小纸条（Desk Note）**：文字表达统一收敛到 `Status Card`、`Couple Conversation` 与暗房冲印照片背面文案，避免出现第四套文字发布入口。
   - **`Common Memories` vs `Film Roll / Darkroom Photo Wall`**：
     - `Common Memories` = 全量多模态时间轴归档库（文字、语音、情感胶囊、状态卡片）；
     - `Film Roll & Darkroom Photo Wall` = 纯影像仪式化策展空间（从共同回忆、状态卡片或手动补片中选卷、拉片、举灯显影、暗房冲印后挂上房间照片墙）。
   - **房间内 6 器物分工**：
     - **4 个房间原生核心器物**：① **暗房晾片照片墙**（挂起已冲印照片 + 3D 翻转看背面日期/心情/文案，同时展示最新状态卡）、② **书桌胶片暗盒**（选卷、拖拽拉片、举到暖灯下负片转正片、暗房冲印）、③ **书桌暖灯**（`Warm Lamp Resonance` 零文字轻触共鸣 + 同在双光晕）、④ **窗景/黑胶唱机**（共享视觉氛围 + 本地白噪音）。
     - **2 个零冗余空间传送门**（不重写页面，仅直接跳转现有路由）：⑤ **书桌信纸钢笔 → 私密日记库**、⑥ **书架麦麦小摆件 → 麦麦对话**。

---

## 2. 双人同步、隐私与解绑边界

1. **视觉氛围 vs 白噪音**：
   - **视觉氛围**（支持手动切换或 `auto` 自动随各自本地时间）：
     - `auto`（默认）：`06:00–10:59` → `morning_glow`、`11:00–16:59` → `sunny_afternoon`、`17:00–19:59` → `sunset_blush`、`20:00–05:59` → `warm_lamp`（按各自本地时间渲染，兼容跨时区异地恋）；
     - 手动场景（5 套像素对齐底图，全屋明暗/台灯开关/光影细节随场景独立匹配）：`morning_glow`（清晨微光）、`sunny_afternoon`（晴空午后，自然天光全屋提亮且台灯熄灭）、`sunset_blush`（红晕晚霞）、`warm_lamp`（深夜暖灯）、`rainy_night`（雨夜窗景，专属情绪天气场景，随时手动切换）。
     - 任一方手动切换后，双人房间视觉氛围实时同步；随时可切回 `auto`。
     - **零额外功耗保证**：平时仅挂载当前激活的 1 张静态 WebP 底图（仅切换过渡 600ms 内短暂双层交叉淡入），离开房间或退后台自动暂停局部粒子动画。
   - **白噪音**（雨声 / 暖炉 / 深夜微风，基于 `expo-audio`）：严格本地个人偏好，**默认静音关闭**，进入房间绝不自动外放，且在播放语音或情感胶囊音频时自动暂停。
2. **非监控式同在感（Non-Surveillance Co-Presence）**：
   - 仅当**双方同时停留在 `/room` 路由**时，暖灯呈现双光晕并柔显“TA 也在这间房里”；
   - 绝不暴露伴侣在 App 其他页面的在线状态或“最后上线时间”；
   - 提供个人设置开关（`room_copresence_enabled`，默认 `true`），允许单方关闭同在提示。
3. **未配对与解绑（`ADR-0006`）**：
   - **未配对**：可进入「独处暖灯房」使用日记、麦麦、个人氛围与白噪音，共享器物（照片墙、胶片暗盒）展示温和的绑定引导。
   - **解绑后**：立即切断共享房间状态、暖灯余温与暗房晾片墙访问（随解绑进入 30 天过期隔离），前端实时退回独处态。

---

## 3. 分阶段交付范围

### Phase 1（沉浸房间与暗房核心闭环）
1. **2.5D 分层全景房间（`/room`）**：
   - 横向约 `1.45x` 屏宽可手势缓滑视差（`Reanimated` + `Gesture Handler`）；
   - 归一化 `0..1` 热区锚点引擎（支持 Google Flow 视觉资产无缝替换）；
   - 程序化暖灯光晕、同在双光晕涟漪、细雨/光尘粒子与氛围切换过渡；
   - 6 个器物热区完整串联 + 首页/探索双入口。
2. **暖灯轻触共鸣（`Warm Lamp Resonance`）**：
   - 点击/长按台灯发送暖金光晕涟漪 + 触觉反馈（双方同在时实时 WebSocket 广播）；
   - 伴侣不在房间时记录“TA 留了一盏灯”余温时间戳（如“12 分钟前点亮”），伴侣下次进房柔和展示。
3. **电子胶片 & 暗房冲印核心闭环（无红圈/涂鸦标注）**：
   - **选卷与拉片**：自动按时间/主题汇总 `Common Memories` 与 `Status Card` 中的照片入卷（并支持手动从相册补片入卷），支持横向拖拽拉出胶片条逐帧浏览（带齿孔与轻震动反馈）；
   - **举灯负片转正片**：拖拽/长按胶片帧靠近暖灯光晕区，基于「后端 Pillow 负片缓存图 ↔ 原图正片」由 `Reanimated` 实时平滑插值显影；
   - **暗房冲印与晾片照片墙**：点击冲印进入暖红/琥珀安全灯显影动画，冲印完成后用木夹子挂上房间晾片墙，点击挂起的照片支持 **3D 翻转查看背面日期、心情与文案**。
4. **氛围控制与本地白噪音抽屉**：4 种视觉氛围同步 + 本地白噪音开关。

### Phase 2（暗房工坊进阶体验）
1. **手摇胶片放映机**：单指画圈手摇驱动逐帧放映 + 底部电影感标题字幕。
2. **照片墙红线关联**：在已挂墙的照片间连接记忆红线与简短关联标签。
3. **自定义多卷胶片管理**：支持自定义卷名、胶片色温预设与补片排序。

---

## 4. 技术架构与数据模型

### 4.1 后端（FastAPI + Postgres + MinIO + 现有 WebSocket）
1. **新增数据表（Alembic 迁移 `0019_immersive_room_and_darkroom.py`）**：
   - `couple_room_states`（按 `couple_id` 唯一）：
     - `couple_id` (PK/FK)
     - `atmosphere` (`auto | morning_glow | sunny_afternoon | sunset_blush | warm_lamp | rainy_night`, default `auto`)
     - `lamp_lit_by_user_id` (nullable FK)
     - `lamp_lit_at` (nullable TIMESTAMPTZ)
     - `updated_at` (TIMESTAMPTZ)
   - `room_darkroom_prints`（挂在晾片墙上的已冲印照片，每对伴侣建议上限 12–18 张）：
     - `id` (UUID PK)
     - `couple_id` (FK, indexed)
     - `created_by_user_id` (FK)
     - `source_type` (`common_memory | status_card | manual_upload`)
     - `source_id` (nullable UUID)
     - `photo_object_key` (TEXT)
     - `negative_object_key` (nullable TEXT，后端 Pillow 一次生成的负片缩略图缓存)
     - `caption` (TEXT，背面文案)
     - `mood_key` (nullable TEXT，背面情绪)
     - `captured_date` (DATE，背面日期)
     - `wall_slot_index` (INT，晾片绳位置索引)
     - `created_at` (TIMESTAMPTZ)
   - `users` 表新增偏好字段：`room_copresence_enabled` (BOOLEAN, default `true`)。
2. **负片缓存生成服务（零新增原生依赖）**：
   - 使用 Python `Pillow`（后端已有/轻量安装）将原图缩放至宽 `<= 640px`、`ImageOps.invert` + 真实胶片橙色底片色罩（Amber-Orange Film Mask）+ 轻颗粒，保存为 WebP 存入 MinIO 并缓存 `negative_object_key`。
   - 仅在首次请求胶片帧时按需生成并持久化，后续直接返回签名 URL。
3. **REST API（`/api/v1/room/...`）**：
   - `GET /api/v1/room/state`：返回当前房间氛围、暖灯余温、伴侣是否同在、已挂墙 `prints`、可浏览 `film_rolls`（聚合共同回忆/状态卡/手动补片照片与签名正/负片 URL）。
   - `PATCH /api/v1/room/atmosphere`：更新共享视觉氛围并广播。
   - `POST /api/v1/room/lamp-tap`：记录暖灯轻触共鸣并实时广播。
   - `POST /api/v1/room/darkroom/prints`：将指定胶片帧冲印挂上照片墙（或上传手动补片）。
   - `DELETE /api/v1/room/darkroom/prints/{print_id}`：从照片墙取下（不删除原共同回忆/状态卡）。
4. **WebSocket 实时事件（复用 `apps/api/app/realtime`）**：
   - 客户端进入/离开 `/room` 时发送 `room.enter` / `room.leave`（服务端维护内存/Redis 房间内连接集合，仅在双方均在房且双方开启 `room_copresence_enabled` 时下发 `room.copresence`）。
   - 广播事件：`room.atmosphere_updated`、`room.lamp_resonance`、`room.print_added`、`room.print_removed`。

### 4.2 移动端（React Native 0.88 + Expo 58）
- 模块目录：`apps/mobile/src/room/`
  - `roomConfig.ts`：归一化 `0..1` 器物热区锚点配置与氛围视觉预设（与底图解耦）；
  - `RoomCanvas.tsx`：2.5D 横向视差画布 + 粒子/光晕层 + 热区交互；
  - `WarmLampOverlay.tsx`：暖灯涟漪动画 + 同在双光晕；
  - `FilmDarkroomModal.tsx`：拉片浏览 + 举灯负片转正片插值 + 暗房显影冲印动画；
  - `PhotoWallModal.tsx`：晾片墙照片放大 + 3D Y 轴翻转背面日期/心情/文案；
  - `AtmosphereSheet.tsx`：氛围切换 + `expo-audio` 本地白噪音控制。
- 路由：`apps/mobile/src/app/room/index.tsx`（全屏无 TabBar）。

---

## 5. Google Flow 视觉资产规格单（供 Google Flow + Figma 微调使用）

> 工程侧将先以精致的暗房渐变占位场景 + 归一化锚点跑通全链路；使用 Google Flow 生成并经 Figma 微调后，直接导出 WebP 放入 `apps/mobile/assets/room/` 即可无缝替换。

### 5.1 所需底图清单（共 5 张，构图视角完全一致，全屋明暗与窗外天色真实联动）
- **文件命名与路径**：
  1. `apps/mobile/assets/room/study-morning-glow.webp`（清晨微光）
  2. `apps/mobile/assets/room/study-sunny-afternoon.webp`（晴空午后）
  3. `apps/mobile/assets/room/study-sunset-blush.webp`（红晕晚霞）
  4. `apps/mobile/assets/room/study-warm-lamp.webp`（深夜暖灯）
  5. `apps/mobile/assets/room/study-rainy-night.webp`（雨夜窗景）
- **技术规格**：
  - 画幅比例：`16:9` 或 `21:9` 横向宽幅全景（推荐 `1920 × 1080` 或 `2160 × 1080`，供手机竖屏横向平影视差）
  - 压缩格式：WebP（质量 `82–86`，单张目标 `350 KB – 650 KB`，3 张总计 `< 2 MB`）
  - 色调基线：对齐 TimeMate 主题 `#161412`（深暖炭底）、`#211D1A`（暗胡桃木）、`#DDA15E`（琥珀暖灯）、`#F2EBE1`（暖米高光）

### 5.2 构图安全区（从左到右，方便归一化锚点精准落位）
- **左侧墙面（`x: 0.08–0.34, y: 0.16–0.48`）**：深暖木墙面 + 一条拉直的细麻绳/晾片绳（留出空间给动态叠加的真实挂墙拍立得照片，**底图上绳子尽量留白或只挂极淡空白夹子**）。
- **中左窗户（`x: 0.36–0.62, y: 0.12–0.50`）**：复古木格窗（深夜星月 / 雨滴玻璃 / 清晨暖雾），窗台一角可放一台复古小黑胶唱机。
- **中央书桌（`x: 0.28–0.72, y: 0.54–0.86`）**：
  - 桌面中右偏上：一盏经典**黄铜琥珀玻璃罩暖灯**（视觉光源核心）；
  - 桌面中左：一个精致的**复古胶片暗盒与半拉出的 35mm 胶片卷**；
  - 桌面左下：摊开的**暖米色信纸本与钢笔**。
- **右侧书架角（`x: 0.74–0.92, y: 0.30–0.68`）**：深木书架 + 一枚柔和暖光的小摆件位（麦麦入口），顶部与底部 `10%` 区域保持低噪点暗色渐变以承托悬浮 HUD。

### 5.3 Google Flow 参考提示词（Prompt Base）
```text
Cozy warm-lamp study room at night, first-person wide panoramic interior illustration,
cinematic stylized 2.5D art with tactile wood grain and soft painterly lighting,
deep warm charcoal shadows (#161412), dark walnut wooden desk, glowing amber glass desk lamp (#DDA15E) in center-right,
vintage 35mm film canister on the left of the desk, open cream-colored stationery notebook with fountain pen on front-left,
empty thin twine clothesline with tiny wooden clips stretched across the left wall for hanging polaroids,
wooden mullioned window in the upper center showing a quiet night sky with warm bokeh lights,
small retro vinyl player on the windowsill, cozy bookshelf on the far right,
intimate romantic long-distance sanctuary mood, no people, no text, no UI elements, 16:9 wide shot
```
*(生成 `rainy-night` 和 `morning-glow` 时，在 Google Flow 中以第一张为参考图固定构图，仅替换窗外描述为 `raindrops streaming down the window glass, moody blue-amber rainy night` 与 `soft golden morning sunlight filtering through sheer curtains, warm dawn glow`。)*
