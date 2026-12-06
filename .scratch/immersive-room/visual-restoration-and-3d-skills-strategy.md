# TimeMate 3D 沉浸房间视觉重塑、质感对齐与 3D Agent Skills 复用策略

> **用途说明**：本文档系统复盘为什么 [gate3_phase4_renders.md](file:///c:/Users/junwen/.gemini/antigravity/brain/8d7cd717-5368-461e-9734-e28466550a1d/gate3_phase4_renders.md) 的 Blender Cycles 实景渲染能拿到盲审 `8.6/10` 的电影级质感，而当前 WebGL2 移动端管线却明显退化；同时给出一套可直接复用的 **「非皮质温软沙发回归 + 多层次床品重塑 + 窗外真实光学景深树景 + 混元/Tripo 重建决策 + 市面高星 3D Agent Skills / MCP 工具链 + 分阶段执行门禁」** 完整方案。

---

## 一、核心根因复盘：为什么 `gate3_phase4_renders.md` 惊艳，而当前 WebGL2 质感大幅退化？

通过逐行比对 Gate 3 渲染脚本 [build_room_master.py](file:///c:/Users/junwen/Documents/ChatGPT/TimeMate-Antigravity-2026-11-20/TimeMate-Antigravity-Workspace/.scratch/immersive-room/assets3d/blender/build_room_master.py) 与当前移动端导出脚本 [bake_mobile_glb.py](file:///c:/Users/junwen/Documents/ChatGPT/TimeMate-Antigravity-2026-11-20/TimeMate-Antigravity-Workspace/.scratch/immersive-room/assets3d/blender/bake_mobile_glb.py)、[RoomScene3DDom.tsx](file:///c:/Users/junwen/Documents/ChatGPT/TimeMate-Antigravity-2026-11-20/TimeMate-Antigravity-Workspace/apps/mobile/src/room/RoomScene3DDom.tsx) 和 [roomStations.ts](file:///c:/Users/junwen/Documents/ChatGPT/TimeMate-Antigravity-2026-11-20/TimeMate-Antigravity-Workspace/apps/mobile/src/room/roomStations.ts)，定位出 **7 个直接导致画质断崖下跌的技术根因**：

### 1.1 管线差异全景对照表

| 对比维度 | Gate 3 Phase 4 实景渲染（`build_room_master.py`，`8.6/10`） | 当前移动端 WebGL2 管线（`bake_mobile_glb.py` + `RoomScene3DDom.tsx`） | 视觉后果 |
| :--- | :--- | :--- | :--- |
| **高模处理方式** | 直接加载未破坏 UV 的 `raw_ai/ai07_sofa_blanket.glb`（`84.8 MB`）与 `ai08_neutral_bed.glb`（`72.4 MB`）原生高精度 UV 网格 | 删除原 UV，强行 `bmesh Collapse` + `Smart UV Project` 切碎成蜂窝碎三角岛，再用 `4 samples` `Selected-to-Active` 笼式重烘焙 | 抱枕折痕与被角出现黑斑与色块撕裂；为遮黑斑被迫换掉温软布艺沙发，改用违和的皮沙发和单色床品 |
| **家具光影与 AO** | 96 samples Cycles 全局光照（`diffuse_bounces=5`），小猫爪底、抱枕夹缝、针织搭毯、被褶自带真实软阴影与接触遮蔽（Contact AO） | 沙发、抱枕、小猫、床铺、台灯、唱机、麦麦全部 `receive_lm=False`，且 WebGL2 `renderer.shadowMap.enabled = false` | 核心家具零漫反射软阴影与接触遮蔽，看起来像“贴在地板/床上的塑料贴纸” |
| **明暗基调（Chiaroscuro）** | 世界环境光近乎纯黑 `(0.008, 0.005, 0.004)`，仅靠 5 处局部 `2400K` 暖光池照亮，暗部隐入深浓胡桃木阴影 | 叠加高强度 `HemisphereLight (0.62)` + `roomCeilingFillLight (1.20)` + 强 `PMREM envIntensity (0.75)` | 把原本高级的深暖明暗反差全部洗成灰平无立体感的“白炽灯平涂” |
| **书桌台灯灯罩** | `Mat_LampAmberDome`：中心清透暖金 + 边缘 Fresnel 琥珀折射玻璃，内部柔和透出暖金灯芯 | `Mat_LampAmberDome` 改为 `transparent: false, opacity: 1.0` 不透明漆面 | 失去蜂蜜琥珀玻璃的温润通透感，看起来像米黄色塑料碗 |
| **色彩与辉光后处理** | `AgX - Medium High Contrast` + 仅针对 `lum > 0.52` 的三级高斯 `2400K` 暖金光晕（`apply_golden_halation`）+ `6%` 暗角 | 缺少选择性暖金 Bloom，直接靠 `CSS filter` 提饱和/对比度，曝光偏亮（`1.12`） | 光源边缘干硬，缺乏深夜庇护所的“微醺光晕呼吸感” |
| **窗外光学关系** | 仅见深靛蓝夜空 + 稀疏微星 + 远处暖黄散景虚化光斑（符合室内 `1.4m` 对焦下的光学浅景深规律） | 窗外摆放剥离花盆的锐利室内绿植（`potted_plant_01`）或像素方块建筑剪影 | 窗外景物在 `1.4m` 室内焦点下依然锐利无比且色温偏亮绿，违背人眼与相机光学规律，显得极假 |
| **机位透视构图** | `20–21mm` 广角 `3/4` 斜向建筑对角构图，同时交代两面墙转角、屋顶木梁与前中后三层纵深 | 大部分机位改为 `90°` 垂直贴墙正拍，视野扁平 | 像在拍平面证件照或橱窗陈列柜，丧失 3D 空间的包裹感与纵深层次 |

### 1.2 两条最核心的架构教训

1. **绝不能对已有干净贴图的 AI 3D / CC0 模型执行「删 UV + `Smart UV Project` + 笼式重烘」**：
   - `raw_ai/*.glb` 原模型虽然面数高达数万至十余万三角面（文件大主要是因为内嵌 2K/4K 未压缩 PNG 与高密网格），但其本身 UV 是完整的。
   - **正确轻量化方式**：使用基于 **`meshoptimizer` 的保 UV 减面**（`@gltf-transform/cli simplify` 或 Blender `Decimate` 勾选保护 UV 边界），**100% 保留原始 UV 与原装纹理拓扑**，只把原始纹理缩放到 `1024×1024 WebP`，既能让 `84 MB` 降至 `1.2 MB` 左右，又不会产生任何黑斑或纹理撕裂。
2. **「家具吃不到 Lightmap + 运行时无 ShadowMap」是塑料感的万恶之源**：
   - 移动端不开实时 ShadowMap 是正确的性能选择（参考 Bruno Simon *My Room in 3D*），但这要求**所有静态/半静态大件家具（沙发、搭毯、床铺、被褥、书架、书桌）必须拥有第二套无重叠光影 UV（`UVLight`）并接受 Cycles Lightmap**，或者把 Cycles `Combined`（漫反射+软阴影+AO）直接烘入高模转低模的漫反射纹理中。

---

## 二、色彩美学与材质体系重构规范（Visual Target Contract）

依据 `create-game-assets` 技能的 `references/art-direction.md` 十轴视觉系统契约，将全屋视觉锁定为 **「深夜 `2400K` 微醺庇护所（Intimate Nocturnal Amber Sanctuary）」**，所有未来改动必须严格服从以下 **60-30-10 + 3% 冷暖对冲法则**：

| 配色角色 | 占比 | 标准色板（线性/sRGB 基准） | 材质物理属性（PBR）约束 | 严禁出现的漂移错误 |
| :--- | :---: | :--- | :--- | :--- |
| **60% 环境暗调基底** | `60%` | 深灰褐灰泥墙 `#2B2520` · 深胡桃木地板 `#2E1E13` · 胡桃木梁/家具 `#593E28` / `#3F2B1C` · 暖黑阴影底 `#140F0B` | 灰泥墙 `Roughness 0.90–0.95` 微凹凸；胡桃木半哑光 `Roughness 0.48–0.58`，禁止高反光镜面漆 | 禁止全局补光把阴影洗成死灰/发粉；禁止高饱和橙红木纹 |
| **30% 温润织物主体** | `30%` | 暖可可燕麦绒布沙发 `#AEA08E` · 粗针织米麦搭毯 `#9E8B74` · 燕麦亚麻被面 `#C8B092` · 深炭灰床尾毯 `#3A3532` · 陶土腰枕点缀 `#8D5438` · 编织黄麻毯 `#7A5A3A` | 织物必须具备 `Roughness 0.85–0.96` + **布料边缘柔绒感 `Sheen`** + 粗细织物肌理反差（针织粗纹 vs 水洗亚麻平纹 vs 短绒沙发） | **严禁使用高反光皮质沙发**；严禁床品通体单一死板纯白/灰白 |
| **10% `2400K` 暖光焦点** | `10%` | 半透蜂蜜琥珀灯罩 `#F59E2D` · 蜡烛杯暖焰 `#F7A83B` · 门顶磨砂气窗 & 壁灯 `#FCA845` | 自发光线性值严格控制在 AgX 安全区（不冲成纯 `#FFFFFF`），仅照亮半径 `1.2–1.8m` 局部桌面/沙发/床头区 | 禁止用不透明米黄罩替代半透琥珀灯罩；禁止全屋均匀铺光 |
| **< 3% 窗外冷夜反差** | `<3%` | 深靛蓝夜空 `#0B1324` · 夜色树影 `#0F1A22` · 光学散景暖街灯 `#E8A85A` | 保持深沉低饱和与物理光学浅景深虚化，与室内 `2400K` 暖光形成冷暖呼吸对比 | 禁止窗外出现高亮白天翠绿树叶或锐利锯齿像素窗格 |

---

## 三、四大痛点逐项重塑方案（保留修复 vs 混元/Tripo 重新建模）

### 3.1 沙发与抱枕：换回非皮质温软布艺款（还原 `render_03` 的灵魂质感）

- **用户核心诉求**：不要皮质沙发，换回原本带有粗针织搭毯与松软抱枕的非皮质布艺款，零穿模，质感贴近真实织物。
- **方案 A（推荐首选：保 UV 无损轻量化还原 `raw_ai/ai07_sofa_blanket.glb`）**：
  1. **严禁重展 `Smart UV`**，直接对 `raw_ai/ai07_sofa_blanket.glb` 执行保 UV 网格化简：
     ```bash
     npx @gltf-transform/cli simplify raw_ai/ai07_sofa_blanket.glb baked_mobile_ai/sofa_cloth_uv_kept.glb --ratio 0.04 --error 0.005
     ```
     将三角面从原高模无损压至 `~14,000–18,000 Tris`，原始精细针织纹理与布艺折痕 UV **100% 完整保留**。
  2. 将原内嵌漫反射贴图无损缩放至 `1024×1024 WebP`，在贴图空间复刻 `build_room_master.py` 的暖可可燕麦乘算色调 `(0.68, 0.57, 0.46)`，并叠加一张高频平铺微织物法线贴图（Detail Normal / `rough_linen` 缩放 `12x`）与 `THREE.MeshPhysicalMaterial` 的织物柔绒属性（`sheen: 0.65, sheenRoughness: 0.78, sheenColor: '#F2DEC4'`）。
  3. 对双人坐垫与针织搭毯开启 `UVLight` 接收全屋 Cycles 软阴影烘焙，小猫底部再叠一层柔和高斯接触阴影（Contact Shadow Decal），彻底根除“小猫浮在沙发上”的问题。
- **方案 B（若后续交互需要独立掀动搭毯或拨动抱枕：混元 / Tripo 分件重建模）**：
  - 使用 **腾讯混元 Hunyuan3D-2.1** 或 **Tripo 2.5** 以 `references/ref-03-portrait-sofa-cat-darkroom.jpg` 为视觉锁定参考，分 **3 个独立零件** 生成后再在 Blender 中做软接触贴合：
    1. **主体沙发 (`Sofa_FabricFrame`)**：实木胡桃底座扶手 + 暖燕麦亚麻棉布双人座垫与靠背（无搭毯、无抱枕），方便精确测量坐垫顶面高度；
    2. **独立针织搭毯 (`Sofa_ChunkyKnitThrow`)**：粗棒针织麻花纹羊绒搭毯，单独 draped 搭在左侧靠背与坐垫上（仅保留 1cm 安全净空绝不穿模）；
    3. **一对独立亚麻抱枕 (`Sofa_Pillow_L/R`)**：暖燕麦棉麻与鼠尾草暖灰亚麻，斜靠左右扶手角，使用物理布料模拟（Blender Cloth Drop）轻压贴合坐垫，零穿模且面向房间。
  - **可复用混元 / Tripo 建模提示词**：
    > `Modern cozy Scandinavian-vintage two-seater loveseat sofa with warm dark walnut wooden armrests and legs, thick plush warm cocoa-oatmeal brushed cotton-linen upholstery cushions, clean soft fabric seams, matte textile, neutral studio white background, clean quad-friendly silhouette, no throw blanket, no pillows, PBR textures.`

---

### 3.2 床上用品：告别单调纯色，重建多层次暖调织物（复刻并超越 `render_04`）

- **问题诊断**：上一版为了消除 AI 贴图暗斑，粗暴把整床换成了单一燕麦纯色纹理，失去了 `ref-04` 与 `render_04` 中「深胡桃木床架 + 暖燕麦松软被褥 + 深炭灰针织床尾搭毯」的层次感。
- **方案 A（推荐首选：保 UV 还原 `raw_ai/ai08_neutral_bed.glb` + 色彩分区提纯）**：
  1. 对 `raw_ai/ai08_neutral_bed.glb` 同样改用 `meshoptimizer` 保 UV 减面（保留原模型自带的多层被面、枕头、床尾炭灰搭毯完整 UV 边界与褶皱结构）。
  2. 在原装贴图（非 `Smart UV` 重烘！）上做精准的局部色彩提纯：提亮发泥的暗部折痕（消除枕角死黑），保留**「暖燕麦亚麻被面 (`#C8B092`) + 深炭灰粗纺床尾搭毯 (`#3A3532`) + 深胡桃木床头板 (`#452E1E`)」**的三层明暗对比，并叠加 `rough_linen` 微织物凹凸与 `Sheen`。
  3. 开启 `UVLight` 接收 `Light_BedSconce`（床头壁灯）和 `Light_BedSoftSpill` 在被褥褶皱上的 Cycles 软阴影。
- **方案 B（进阶质感升级：Blender/混元增加第 4 层跳色腰枕 + 软折叠被角）**：
  - 在左右两个燕麦主枕前方中间，加摆 **1 个温润陶土棕 / 焦糖赤陶粗亚麻小腰枕 (`#8D5438`)** 打破对称单调；
  - 若希望床铺达到与沙发同等级别的高精度布料褶皱，可用 **Hunyuan3D-2.1 / Tripo** 基于 `ref-04` 重建床品层：
    > `Cozy minimalist solid dark walnut platform bed with layered tactile bedding: crisp warm ivory bottom sheet, puffy natural oatmeal washed-linen duvet gently folded back, charcoal-slate textured knit throw blanket draped casually across the foot of the bed, two plump oatmeal linen sleeping pillows and one terracotta-rust accent lumbar pillow, warm matte fabric, studio white background, PBR textures.`

---

### 3.3 窗外树景与夜景背景：用「Cycles 真实物理景深双层全景」彻底取代假树与像素框

- **核心原理**：人在室内 `1.4m` 书桌前看窗外夜色，光学物理上必然是 **「窗框清晰锐利 → 近窗夜树柔焦微虚（Optical DoF） → 远景城市/街灯化作圆润暖金散景光斑（Optical Bokeh）+ 深邃冷靛蓝夜空」**。任何直接放入 WebGL2 视野的低模绿叶或手绘小方块都会打破光学一致性。
- **电影级低成本落地策略（Offline Cycles Optical-DoF Multi-Plane Panorama）**：
  1. **离线在独立 Blender 室外场景搭建真实三维庭院夜景**：
     - 放入高精度 `jacaranda_tree`（无需减面成碎三角，保持百万面完整枝叶美感）以及近处错落院墙枝桠、中景建筑群剪影、远景高矮错落带发光暖窗的楼宇与低空夜雾体积光（`Principled Volume` 极淡夜雾）；
     - 打上真实的冷蓝月光背光（Rim Moonlight）和极弱的室内暖光向窗外枝叶边缘的溢色。
  2. **架设匹配北窗视角的相机，开启 Cycles 物理光圈景深（`Depth of Field: Aperture f/2.2`，焦点设在室内 `1.4m` 处）**，分别渲染两张带真实光学虚化的贴图（每张 `1024×1024 WebP`，总计仅 `~300 KB`）：
     - **Layer 1 —— 近窗夜树剪影透明层 (`tex_window_trees_dof_rgba.webp`)**：放置于窗外 `0.85m` 微弧面，渲染只勾选树冠枝叶（Transparent Background Alpha）。既有真实枝叶穿插与月光边缘勾边，又有柔美摄影级浅景深；运行时施加极轻微的正弦风摆 UV/网格微动（振幅 `< 1.5cm`）；
     - **Layer 2 —— 远景城市散景与星月夜空 (`tex_window_sky_bokeh.webp`)**：放置于窗外 `2.80m` 微弧面，自带真正物理光线追踪算出的六边形/圆形暖灯散景光斑与渐变夜空、薄云、微月。
  3. **多氛围扩展**：同理可为 `rainy_night`（湿润玻璃雨痕 Normal Map + 冷蓝紫散景）、`sunset_blush`（余晖染红云层与树冠暖金剪影）、`morning_glow`（晨雾穿透树叶的丁达尔微光）各离线渲染一张全景底图，**画质直接提升至摄影大片级别且移动端零 Draw Call 压力**。

---

### 3.4 全屋 15 件核心器物处置评估表（保留 / 保 UV 精修 / 混元与 Tripo 重建）

| 资产名称 | 当前状态问题 | 建议处置策略 | 优先级 |
| :--- | :--- | :--- | :---: |
| `LIB01` 沙发与抱枕搭毯 | 被误换为皮沙发且抱枕曾穿模 | **换回 `raw_ai/ai07_sofa_blanket.glb` 保 UV 减面**（或混元/Tripo 分件重建布艺款）+ 接收 Lightmap | **P0** |
| `LIB02` 休憩床铺 | 原 UV 被破坏后强行改纯色显得单调 | **用 `raw_ai/ai08_neutral_bed.glb` 保 UV 减面** + 色彩提纯 + 加 1 个陶土色腰枕 + 接收 Lightmap | **P0** |
| `Outside_*` 窗外树与夜景 | 低模盆栽假树 + 手绘像素方块楼 | **改用 Blender Cycles f/2.2 物理景深离线预渲染双层弧面（树冠透明层 + 远景散景夜空）** | **P0** |
| `Hero_AI02` 书桌琥珀台灯 | 玻璃灯罩被改成不透明米黄塑料 | 恢复 **Fresnel 半透蜂蜜琥珀玻璃 Shader**，内嵌柔光灯芯 + `Selective Warm Bloom` | **P0** |
| `Hero_AI06` 书桌摊开日记本 | 当前为 3 个简单 `make_box` 拼凑 | 下一阶段 **在 Blender 精建硬壳圆脊+微拱双页+翻页骨骼**（或保留平坦右页贴合区以便挂载 `<Html>` 输入框） | **P1** |
| `Hero_AI03` 复古手提黑胶唱机 | 整体静态不可动，边缘偏糊 | **Tripo / 混元或 Blender 拆件**（箱体 + 独立 `Disc` 旋转轴 + `Tonearm` 唱臂摆动轴），保 UV 减面 | **P1** |
| `Hero_AI05` 35mm 胶片暗盒 | 胶片条带未拆出，无法拉片显影 | 在 Blender 补充 **可抽出齿孔胶片条网格 + 显影 GLSL Shader 载体** | **P1** |
| `Hero_AI01` 熟睡橘白小猫 | 缺少坐垫接触阴影，略显悬浮 | 保留 `ai01_sleeping_cat_real.glb` 保 UV 减面 + **垫底柔和接触阴影贴片（Contact AO Decal）** | **P1** |
| `Hero_AI04` 书架麦麦摆件 | 模型可爱，但受顶灯平光影响立体感下降 | 保留保 UV 减面，降低环境平光后通过 **帽檐下 `Light_MaMaiUnderHat` 暖光勾勒立体感** | **P2** |
| `Deco_BookshelfBooks` 书架藏书 | 已修复穿模，但烫金书脊细节偏糊 | 提升 `tex_books_atlas` 至 `1024×512` 并保留书脊法线凹凸贴图，增强皮革与布面书脊质感 | **P1** |
| `PolaroidPhoto_01..11` 晾片墙 | 相纸微暗，缺乏微弱背光与纸张厚度 | 微提相纸白边暖度与 `Roughness 0.72` 微光感，保留木夹铰链轴心待第 6 阶段 3D 翻面 | **P2** |
| `LIB03` 蜡烛玻璃杯 & 陶瓷杯 | 效果已较好，可微调玻璃边缘折射 | 保留现有玻璃物理材质，结合 Selective Bloom 让烛芯泛出柔和 `2400K` 微晕 | **P2** |
| `LIB04` 暗房相机 & 琥珀药水瓶 | 效果良好 | 保持，补充边柜表面来自 `Darkroom_MiniNightlight` 的 Cycles 漫反射暖光晕 | **P2** |
| `LIB05` 书架闹钟 & 绿植 | 闹钟玻璃已修复，绿植质感尚可 | 保持，随书架整体接收 Lightmap AO 阴影 | **P2** |
| `Arch_*` 墙面/地板/房门/木梁 | 质感不错但被全局补光冲淡了明暗 | 降低运行时环境平光 + 提升 Cycles 烘焙至 `96 samples` 保留木纹与墙角深邃 AO | **P1** |

---

## 四、WebGL2 渲染管线「1:1 对齐 Cycles 实景质感」五步改造清单

1. **双 2K Lightmap 图集全覆盖（建筑 + 核心家具全进 Cycles 烘焙）**：
   - 拆分为 **`Lightmap_Arch_2k.webp`**（墙地顶梁门窗）与 **`Lightmap_Furn_2k.webp`**（沙发、搭毯、床铺、书架、藏书、书桌、茶几、地毯），在 Blender Cycles `96 samples + OIDN 降噪` 下烘焙完整 Direct + Indirect GI 与家具夹缝 AO。
   - **关键规则**：对大件家具绝不覆盖第一套材质 `UVMap`，只在不重叠的 `UVLight (TEXCOORD_1)` 上烘焙光照贴图，确保贴图纹理清晰度与真实软阴影兼得。
2. **大幅削减破坏对比度的全局平光（恢复 `build_room_master.py` 的微醺光影比）**：
   - 在 `RoomScene3DDom.tsx` 中 **移除 `roomCeilingFillLight`**；
   - 将 `hemiLight.intensity` 从 `0.62` 降至 **`0.08`**（暗部暖黑基调 `#1E1712`）；
   - 将 `scene.environmentIntensity` 从 `0.75` 降至 **`0.28`**（仅保留金属黄铜与玻璃杯的高光轮廓，不再洗白布料暗部）；
   - 将所有局域光（`lampPointLight`、`candlePointLight`、`sconcePointLight`）收敛为高衰减局部暖光池，让房间重新拥有“灯亮处温暖、角落深邃安静”的呼吸对比。
3. **重做 `Mat_LampAmberDome` 半透蜂蜜琥珀灯罩 Shader**：
   - 使用 `ShaderMaterial` 或双层校准材质还原 `render_02_north_desk.png` 的标志性台灯罩：正对视角处半透明暖蜜琥珀（能隐约看见内部发光灯芯），切线边缘处呈现更浓的焦糖琥珀折射光泽，且线性亮度钳制在 `AgX` 安全范围内。
4. **引入轻量级 `2400K` 暖金选择性光晕（Selective Warm Bloom）+ 暗角 + AgX 胶片影调**：
   - 使用 Three.js 官方 `EffectComposer` + `RenderPass` + `UnrealBloomPass`（或 `postprocessing` 库的半分辨率 `BloomEffect`）：
     - 高阈值 `luminanceThreshold = 0.82`（确保只有灯泡核心、烛焰、壁灯罩、门顶气窗和月亮产生光晕，绝不泛白雾）；
     - 低强度 `intensity = 0.24`、暖金着色，精准复刻 `build_room_master.py` 中的 `apply_golden_halation()`。
5. **7 驻留机位全部改用 `3/4` 斜向建筑纵深构图（对齐 `build_room_master.py` `CAM_SPECS`）**：
   - 例如主视角/书桌机位略向左侧退后并斜向北偏东观察（同步带出左侧晾片墙边缘、整扇夜色高窗、右侧书架转角与头顶木梁）；床铺机位站在西北角斜望床铺+床头壁灯+雕板门框，全面激活空间的立体层次。

---

## 五、市面上专门用于 3D 场景 / 游戏美术 / Blender / Three.js 的高价值 Skills 与 MCP 工具矩阵

在接下来的重塑实战中，建议搭配以下经过验证的专项 Skills 与 MCP 工具，能显著提升 AI 在 3D 拓扑、材质审美、灯光烘培与 Three.js 渲染上的专业度：

### 5.1 本机已就绪可直接调用的美术技能

| 名称 | 路径 / 来源 | 核心能力 | 在本项目中的复用方式 |
| :--- | :--- | :--- | :--- |
| **`create-game-assets`** | `C:\Users\junwen\.agents\skills\create-game-assets\SKILL.md` | 包含 `references/art-direction.md`（10 轴视觉系统、防漂移规则）、`references/three-d-pipeline.md`（拓扑/UV/法线/材质/LOD 门禁）及 **`scripts/build_preview_sheet.py` 多图拼版质检脚本** | 每次烘焙或调色后，自动生成与 `gate3_phase4_renders.md` 同屏对照拼图做像素级盲审，防止风格跑偏 |

### 5.2 GitHub 开源高星 3D / Three.js / Blender Agent Skills（可直接装入本地 `~/.gemini/config/skills/`）

| Skill 仓库 | 适用领域 | 核心优势（针对本项目痛点） | 安装 / 获取命令 |
| :--- | :--- | :--- | :--- |
| **`CloudAI-X/threejs-skills`** | 纯 Three.js `r186+`（精准匹配本项目 `three@^0.187.0`）+ `gltf-transform 4.5` | 拆分 10+ 专项 `SKILL.md`（PBR 材质、光照与阴影烘焙、Draco/KTX2/Meshopt 加载、GLSL 着色器、Selective Bloom 后处理），杜绝 AI 写出过时 Three.js 代码 | `npx skills add CloudAI-X/threejs-skills` 或克隆至 `~/.gemini/config/skills/` |
| **`emiliodominguez/threejs-skills`** | Web 3D 模型诊断与资产优化 | 内置专门的 **`threejs-model-fix`**（专门检查并修复模型穿模、法线翻转、缩放基准与材质错误）与 `gltf-transform` 压缩流水线 | `git clone https://github.com/emiliodominguez/threejs-skills` |
| **`EnzeD/r3f-skills`** | Three.js / R3F 视觉验证与灯光材质 | 所有光照、ToneMapping、后处理与相机代码均经过无头 Chromium 像素截图验真，强约束曝光与色彩平衡 | `npx skills add EnzeD/r3f-skills` |
| **`MengTo/Skills` (`3d` / `threejs`)** | 空间审美、氛围微粒与建筑漫游 | 聚焦沉浸式 3D 房间美学、粒子微尘、天空渐变与电影级镜头阻尼感，专门提升网页/WebGL 作品的艺术高级感 | `https://github.com/MengTo/Skills` |
| **`vladmdgolam/agent-skills` (`blender-mcp`)** | Blender Python 自动化与视口实时检视 | 教会 Agent 如何通过 `bpy` 检查材质节点、UV 通道、Cycles 烘焙参数与 glTF 导出校验 | `https://github.com/vladmdgolam/agent-skills` |

### 5.3 3D 建模、视口自检与资产生成 MCP 工具链

| 工具 / 插件 | 定位 | 解决的核心痛点 |
| :--- | :--- | :--- |
| **`ahujasid/mcp-for-blender`**（原 `blender-mcp`） | Blender 实时 MCP 桥梁 | 让 AI Agent 直接连接运行中的 Blender 5.2，边调摆放/材质/灯光边回传视口截图检查穿模，彻底告别“盲改脚本 → 导完才发现穿模/悬空”的低效循环 |
| **`Tripo-Developer/tripo-mcp` / `Tripo-Studio-MCP`** | Tripo3D 官方 MCP | 直接在对话中发起 Image-to-3D 建模、智能重拓扑（Quad/Low-poly）与 PBR 贴图生成并导回 `.glb` |
| **`Tencent-Hunyuan/Hunyuan3D-2`**（Hunyuan3D-2.1） | 腾讯混元开源 3D 生成 | 开源可控、白底三视图/参考图几何还原度极高，适合重做针织搭毯、分体式硬壳日记本、唱机等高精度英雄道具 |
| **Antigravity Marketplace `Meshy` 插件** | 商业级 AI 3D 生成 & PBR 贴图插件 | 已上架官方合作市场（`antigravity-plugins-partners/plugin/meshy`），支持文本/参考图直出游戏级 PBR `.glb` 资产 |

---

## 六、后续动手改造的标准执行 SOP（防翻车五步闭环）

下次准备正式动手重塑 3D 房间时，严格按以下 **3 个验证闸门** 推进（前一个闸门图片盲审不通过，绝不进入下一步）：

1. **Step 1（安装 3D 技能与工具准备）**：
   - 将 `CloudAI-X/threejs-skills`（重点取 `materials`、`lighting`、`postprocessing`、`loaders`）与 `emiliodominguez/threejs-skills`（取 `threejs-model-fix`）导入本机技能目录，配合本机 `create-game-assets` 使用。
2. **Step 2（Gate A：单件家具与窗景独立过关）**：
   - 对 `ai07_sofa_blanket.glb` 与 `ai08_neutral_bed.glb` 执行 **`gltf-transform simplify` 保 UV 减面**（绝不用 `Smart UV Project` 重烘！），补充陶土色小腰枕与微织物法线/Sheen；
   - 用独立 Blender 室外场景以 Cycles `f/2.2` 景深渲染出 **近窗夜树透明弧面贴图 + 远景城市散景夜空贴图**；
   - **Gate A 验收**：在 Blender 内用 Cycles 渲染单件特写与窗景对照图，肉眼确认 100% 追平 `render_02 / render_03 / render_04` 质感。
3. **Step 3（Gate B：双 2K Lightmap 全覆盖烘焙）**：
   - 为建筑硬装与全部静态家具生成第二套 `UVLight`，在 Cycles `96 samples + OIDN` 下烘焙 `Lightmap_Arch_2k.webp` 与 `Lightmap_Furn_2k.webp`（小猫、抱枕、搭毯、被褶全部拥有真实接触阴影与软阴影）。
4. **Step 4（Gate C：WebGL2 光影重平衡 + 3/4 斜向机位 + 拼图盲审）**：
   - 在 `RoomScene3DDom.tsx` 中砍掉 `roomCeilingFillLight`，压低 `HemisphereLight` 至 `0.08` 与 `envIntensity` 至 `0.28`，恢复半透蜂蜜琥珀台灯罩与 `2400K` Selective Warm Bloom；
   - 在 `roomStations.ts` 中恢复 `3/4` 斜向建筑构图机位；
   - 使用无头 Chrome 截取 5 机位 QA 图，并用 `create-game-assets` 的 `build_preview_sheet.py` 与 `gate3_phase4_renders.md` 原图拼成对比图板并排验收。
5. **Step 5（验证与出包）**：
   - 确认 5 视角 QA 拼图完全满意后，再执行 `scripts\verify.ps1` → `rebuild_preview_apk.py` → `verify_apk_file_smoke.py` 出包真机测试。

### 附：下次启动改造时可直接复制给 AI 的指令模板

```markdown
请读取 `.scratch/immersive-room/visual-restoration-and-3d-skills-strategy.md` 与 `.scratch/immersive-room/assets3d/blender/build_room_master.py`，并加载 `create-game-assets` 技能（以及已安装的 `threejs-skills`），严格按策略文档中第六节的 Gate A → Gate B → Gate C 顺序重塑 3D 沉浸房间：
1. 沙发换回 `raw_ai/ai07_sofa_blanket.glb` 保 UV 减面方案（或混元/Tripo 重建分件布艺款）；
2. 床铺用 `raw_ai/ai08_neutral_bed.glb` 保 UV 减面还原双拼层次并增加陶土色腰枕；
3. 窗外重做为 Cycles f/2.2 光学景深双层夜景（近景夜树透明弧面 + 远景散景夜空）；
4. 家具全部开启 UVLight 接收 Cycles 软阴影烘焙，WebGL2 移除平光补光，恢复半透蜂蜜琥珀灯罩与 2400K 选择性暖金 Bloom。
每个 Gate 完成后先出对比渲染图让我审批，再进入下一步。
```
