# TimeMate UI 打磨 — P4 C 组：伴侣私聊页 + 麦麦 AI 对话页

来源：`timemate_ui.md` §3（气泡/横幅/输入栏通用规范）、§4.5（伴侣私聊）、
§4.6（麦麦）。只改两个文件，未碰共享组件与其它页面。

## 改动文件

### 1. `apps/mobile/src/messages/ConversationScreen.tsx`（伴侣私聊本体）
- `createStyles` 增加 `theme: TimeMateTheme` 参数（3 处调用点：
  `ConversationStatusStrip`、`ConversationScreen`、`VideoThumbnailBubble`
  均已接线），新增本地 `hexToRgba` 小工具。
- **背景光斑**：本页没有可缩放的光斑组件——背景是共享 `Screen` 的
  烘焙 `home-bg-*.webp`（`AppChrome.tsx`，不在本次范围），且
  `theme.bg.chatOrbOpacityScale`（深 0.35 / 浅 0.50）在全仓库无任何
  调用点。折中方案：在内容层最下垫 `chatDimVeil`（画布底色
  `theme.bg.baseGradient[0]`，不透明度 `1 - orbs[0].opacity ×
  chatOrbOpacityScale`），使有效光斑 ≈ 深 0.72×0.35≈0.25、浅
  0.85×0.50=0.43，约等于 spec 上限（深 ≤0.25 / 浅 ≤0.45，深色多
  0.002 属取整误差）。**token 未改动。**另实测：深色背景图本身已很暗
  （均值 RGB 56/36/20，最高 93/59/33），遮光罩主要压掉琥珀光斑，
  不会把页面压成纯黑。
- **气泡**：对方气泡 `theme.surface.bubbleOther` + `theme.border.subtle`
  细边；我方气泡 `theme.surface.bubbleSelf` + `theme.border.bubbleSelf`
  细金边；我方气泡文字 `theme.text.primary`。本文件气泡原本就没有
  模糊滤镜与角落亮斑，改后仍无。
  - 偏差：对方气泡边用 `border.subtle`（深 0.14 / 浅 0.28），spec §3
    写的是深 0.12 / 浅 0.32——以 token 为准，差值肉眼不可辨。
- **在线绿点**：由 11dp `mint` + 2px `desk` 边改为 8dp
  `theme.semantic.activeText` + 1.5px `theme.bg.baseGradient[0]` 描边。
- **沟通状态提示条**：`theme.surface.l1` + `theme.border.subtle`
  （L1 静谧层）；左侧闹钟图标与右侧「调整」均用 `theme.text.accent`。
- **图片消息**：`messageImage` 圆角由 `radius.medium`（14）改为 16；
  `mediaBubble` 本已是 16 + 裁剪；深色加 0.5px 半透明白边
  `rgba(255,255,255,0.35)`；浅色加暖棕投影（`#B88450`，0.14）。
  - 平台限制：`overflow: hidden`（圆角裁剪必需）会在 iOS 上裁掉外投影，
    浅色阴影以 Android elevation 为准；如需 iOS 也见效，要给气泡加
    外层投影容器（涉 Pressable 结构，留待后续）。
- **输入栏**：`composerLayer` 背景改为页面底色
  `theme.bg.baseGradient[1]` 88% 融合（spec 85%–92%），上方 0.5px
  `theme.border.subtle` 分割线。
  - 限制：内层 `MessageComposer` 的 root 仍盖一层
    `glassSurfaceStrong`（该文件不在本次范围），故融合背景只在
    预览/提示区可见，分割线可见。
- 未动：返回按钮（42×42，§3 要求 38×38 L1——属通用 Header，留给
  P4 通用组）、`conversation/index.tsx`（仅加载态，无对应 spec 项）。

### 2. `apps/mobile/src/app/mamai/index.tsx`（麦麦）
- `createStyles` 增加 `theme` 参数；新增 `LinearGradient` import。
- **顶部双按钮**：「新话题」「守护与偏好」改为紧凑 L1 玻璃胶囊：
  高 32dp、全圆角、`theme.surface.l1` + `theme.border.subtle`，
  去掉顶部高光边；文字用 `theme.text.accent`。选中态
  （`headerPillActive` 琥珀底）保持不变。
- **隐私横幅**：`theme.surface.l1` + `theme.border.subtle`（L1 静谧条），
  去掉顶部高光边；锁图标用 `theme.text.accent`。横幅文字颜色未动。
- **气泡**：麦麦气泡 `theme.surface.bubbleOther` + `border.subtle`；
  我方气泡 `theme.surface.bubbleSelf` + `theme.border.bubbleSelf`；
  我方文字 `theme.text.primary`。
- **建议卡片组**：含 `draft_cards` 的消息气泡追加
  `draftGroupBubble`（`theme.surface.l2`，外层总容器）；本文件内的
  建议子卡（`draftCallout`，用于参考表达/冲突分析推荐）改用
  `theme.surface.nested` + `border.subtle`。
  - **未完成（不在本次文件范围）**：`draft_cards` 的 3 张风格卡
    （「轻快分享」等）与其中「填入聊天输入框」按钮在
    `src/mamai/MaMaiRichBlocks.tsx` 内，其内部卡片底色目前是
    `rgba(26,22,19,0.72)`（深）/ `rgba(255,250,244,0.85)`（浅），
    填入按钮为纯色 `colors.amber`——需另一次改动才能对齐
    `surface.nested` 与 CTA 渐变。
- **「填入聊天输入框」按钮（本文件内的 2 处：冲突分析推荐、参考表达）**：
  改为紧凑版主 CTA 琥珀金渐变 `theme.accent.cta`（`LinearGradient`
  横向），文字/图标用 `theme.text.onCta`，**无任何 shadow /
  elevation / bloom**（本文件该按钮原本就无投影，改后亦无）。
  「请麦麦帮我梳理」按钮仍用旧纯色样式，不在此列。

## 验证
- `npx tsc --noEmit`：本组两个文件 0 报错（全仓另有 1 处报错在
  `diary.tsx`，属并行组进行中的改动，与本组无关；另一次运行曾见
  `capsule.tsx` 报错，同样属并行组中间态）。
- `npx eslint`（本组 3 个文件）：0 errors；仅 1 条既有 warning
  （`conversation/index.tsx` 的 `colors` 未使用，该文件未改动）。
- 未跑全量 jest（主 agent 统一跑）。
- 未提交。
