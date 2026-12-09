# TimeMate UI 打磨 — P5 E组完成记录（Header + 隐私/状态横幅）

来源：`timemate_ui.md` §3.1–3.2。只改视觉，不改行为、文案、导航逻辑。

## 新建共享组件

- `src/components/ui/BackButton.tsx`：38×38、borderRadius 13 的 L1
  静谧玻璃返回按钮（surface.l1 + border.subtle，零角落亮斑；浅色加
  theme.shadow.card 轻暖影；chevron-back 20，theme.text.primary）。
  与 spec 字面值的差别：底色优先用 token surface.l1（深
  rgba(38,28,19,0.72) / 浅 rgba(255,249,242,0.74)，接近 spec 的
  rgba(48,35,23,0.65) / rgba(255,250,244,0.82)）；浅色边用
  border.subtle 暖棕细边，未用 spec 的纯白高光边。
- `src/components/ui/PrivacyBanner.tsx`：L1 静谧横幅（surface.l1 +
  border.subtle，minHeight 38，radius 12），左侧图标放在 26×26
  nested 凹槽方块里，默认图标色 theme.text.accent；支持 icon /
  iconColor / textStyle 覆盖。

## Header 收敛

- `src/components/AppChrome.tsx`：`PageHeader` 返回按钮换成
  `BackButton`（覆盖约 15 个使用 PageHeader 的页面）；`IconButton`
  共用的 `iconButton` 样式由 42×42 / radius 14 改为 38×38 /
  radius 13，底色改 surface.l1、边改 border.subtle，去掉顶部高光边
  （`IconButton` 本身目前无调用点，顺带统一）。
- `src/app/mamai/index.tsx`：40×40 headerButton 换成 `BackButton`，
  旧样式删除。
- `src/messages/ConversationScreen.tsx`：42×42 返回按钮换成
  `BackButton`；同名的 `headerButton` 样式保留（「打开麦麦」头像
  按钮仍在用它）。
- `src/app/pairing/index.tsx`：36×36 圆形 backIconButton 换成
  `BackButton`，旧样式删除。

未换成共享组件的返回形态（均非方形返回按钮，不适用）：
- `capsule-result.tsx`「返回修改」、`pairing/index.tsx`「返回」为
  SecondaryButton 文字按钮；`diary-editor.tsx` 的 chevron 是日期
  前后切换；`AuthForm.tsx`「返回登录页」与 `pairing` 同款为文字链接；
  `ImmersiveRoomScreen.tsx`「离开房间」是 3D 场景上的 HUD 胶囊
  （固定深色玻璃，浅色 token 在此不适用）；`conversation/index.tsx`
  本身无返回按钮（头部在 ConversationScreen 内，P4 备注的 42×42
  即此处，已换）。

## 右侧操作胶囊（核对通过）

- 麦麦「新话题」「守护与偏好」：P4 已是 32dp 高、全圆角 L1 玻璃胶囊，
  无亮斑，未动。
- 玩偶灯语「在线 86%」：已是 L1 token，仅 minHeight 由 28dp 提到
  30dp（spec 30–32dp）。

## 隐私/状态横幅收敛

- `src/app/emotion/diary.tsx`：「仅你个人可见」横幅由 GlassCard L1
  换成 `PrivacyBanner`，旧 drawerNotice 样式删除。
- `src/app/emotion/tags.tsx`：保存确认横幅换成 `PrivacyBanner`
 （icon checkmark-circle，图标与文字仍用 mintDark，保留成功语义），
  旧 saved 容器样式删除（其绿底容器改为均匀 L1 底）。
- 核对通过、未动：`src/app/mamai/index.tsx` 隐私横幅（P4 已是 L1，
  图标色 theme.text.accent）、`ConversationScreen.tsx` 沟通状态条
  （P4 已是 L1，含「当前没有设置沟通状态」）；`MaMaiSheet.tsx` 无
  横幅组件，「只对你自己可见」只是头部副标题纯文字；
  `PrivateVentScreen.tsx` 隐私脚注为无容器的纯文字行，无亮斑。

## 偏差

- 横幅图标色用 token `theme.text.accent`（深 #F3D39C / 浅 #B8742A），
  未用 spec §3.2 字面值 #E5BA7F / #C98438（无对应 token，token 优先）。
- BackButton 底色/浅色边见上（token 优先于 spec 字面值）。
- `ImmersiveRoomScreen` HUD 胶囊未动（3D 场景固定深色玻璃）。

## 验证

- `npx tsc --noEmit`：通过，0 错误。
- `npx eslint`（9 个改动文件）：0 errors；仅 1 条 warning——
  `pairing/index.tsx` 的 `radius` 未使用，为改动前已存在（本次未动
  其 import）。
- 全量 jest 未跑（主 agent 统一跑）。未提交。
