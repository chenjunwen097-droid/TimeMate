# 暗房精细资产（issue #23 / T5b）

sculta 参数化重建 + Blender 材质/UV/QA/渲染，独立 GLB 运行时加载，不并入 `immersive-room.glb`。
源脚本：`apps/mobile/assets/room/darkroom-src/*.sculta`（云端 sculta 0.5.0 WASM，`--strict` 水密校验 WT=ok）。
运行时注册表与台面落位：`apps/mobile/src/room/darkroomAssets.ts`。

## QA（Blender 5.2.4 导出后回读验证）

| 资产 | 文件 | 三角面 | 尺寸 m (W×D×H) | 贴图 | 说明 |
|---|---|---|---|---|---|
| 相机 | darkroom-camera.glb | 2,880 | 0.145×0.063×0.086（机身宽 0.140） | 0 | 旁轴真比例、无背带（已拍板）、实体拨盘/快门/取景窗/镜头筒三段、镜头玻璃 transmission |
| 胶片暗盒 | darkroom-film-canister.glb | 724 | 0.057×0.035×0.055（盒体 Ø0.026×高 0.050） | 1×1024 WebP 标签 | 标签有字（TimeMate 400 / 135·36 EXP）、胶片头实体薄片+齿孔布尔 |
| 显影盘 | darkroom-developing-tray.glb | 368 | 0.340×0.275×0.041（含防滑垫） | 0 | 浅盘 shell+盘沿+防滑垫；液体面独立节点 `Darkroom_Tray_Liquid` 供运行时改 emissive/透明度 |
| 镊子 | darkroom-tweezers.glb | 234 | 0.016×0.140×0.003 | 0 | 双臂收分+握持凹槽+软质尖端 |
| **合计** | | **4,206 ≤ +6k ✓** | | **1 ≤ 4 ✓** | 全部节点带 UV（暗盒圆柱投影、其余 smart unwrap）；法线 smooth-by-angle |

旧资产对照（动画/资产方案实测）：旧相机宽约 0.21、背带折面纸片、镜头灰圆片；旧暗盒高 0.11、标签无字色块。本批按真比例重建，问题项均消除。

## 预览图

- `darkroom-camera.png` / `darkroom-film-canister.png` / `darkroom-developing-tray.png` / `darkroom-tweezers.png`：单品近景（Cycles，2400K 暖主光+冷补光）
- `darkroom-tableau-warm.png`：台面组合暖光
- `darkroom-tableau-safelight.png`：安全灯红光下观感

注：Blender 渲染只证比例/细节/材质，不证真机观感；真机验收（台面近看、深浅模式、安全灯）待装包后由 Williams 验收。

## 落位（three.js 坐标，边柜台面 y=0.74，Blender 实测房间 GLB）

相机 (-1.97, 0.74, -0.14) 镜头朝房间内；暗盒 (-1.845, 0.74, -0.005)；显影盘 (-2.02, 0.74, -0.48) 占 T5 隐藏瓶组腾出的区域；镊子 (-1.845, 0.741, -0.30)。

## 未做 / 待联调

- 场景内替换 T5 占位（隐藏旧相机/暗盒节点、加载四件新资产进台面）等 #22 合并后联调，避免与 T5 并行改同一场景文件冲突；本票已备好注册表 + pull reader 多 GLB 路由（按注册文件名请求，未知文件名保持原房间 GLB 行为）。
- 点击行为不变（相机精确规则在 T3）。
