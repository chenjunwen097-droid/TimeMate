# AGENTS.md — TimeMate

## 1. 验证命令（声称完成前必跑）

- **全量验证（Windows，推分支前）**：`.\scripts\verify.ps1`（pytest、ruff 检查/格式、Jest、tsc、expo lint、Web 导出）
- **后端（仓库根目录，uv）**：
  - `uv run pytest`（先跑单个测试文件定位：`uv run pytest apps/api/tests/path/to/test.py`）
  - `uv run ruff check . && uv run ruff format --check .`
- **移动端（`apps/mobile/`）**：
  - `TZ=Asia/Shanghai npm test`（**必须带上海时区**，UTC 下有 6 个时区测试假失败）
  - `npm run typecheck && npm run lint`
  - 访客模式预览：`npm run web`；Web 生产导出：`npx expo export --platform web`
- **Android APK（只许短路径）**：
  - 在 `D:\tm-apk\a\android` 里打，绝不在深路径仓库里打（CMake 撞 Windows 260 字符路径上限）
  - `.\gradlew.bat :app:assembleRelease -x lint -PreactNativeArchitectures=arm64-v8a`
  - 产物：`android\app\build\outputs\apk\release\app-release.apk`

## 2. 工作流路由（Matt skills）

Muse 没有斜杠命令，点名技能触发，如「用 grill-with-docs 对齐」。

- **新功能 / 多文件改动**：grill-with-docs → to-spec → to-tickets → implement-spec（内部驱动 tdd）→ code-review。
  - **硬门**：规格没批不拆票，票没批不写代码，确认点不许自批。
- **修 bug / 回归**：先 diagnosing-bugs 证实根因，再 tdd 红 → 绿，最后 code-review。
- **小改（单文件、20 行内）**：可跳 grill，不许跳红测试/红检查和最小 diff。
- **一轮 messy session 后**：跑 retro 收紧检查或删过期规则。

## 3. 防回归铁律

1. **先复现**：改代码前先有失败的测试或可复现检查（红）。复发缺陷必须证实根因，不许凭猜打补丁。
2. **范围锁定**：动手前列出确切目标文件。清单外正常工作的模块不许碰、不许顺手清理，除非 Williams 明确批准。
3. **最小 diff + 两次停**：一次一个变量。同一问题两次没修好，停下来报已排除原因和新假设，不许盲目重试。
4. **证据**：声称修好必须附实际命令输出/日志。UI 修复要深浅双模式截图；原生/启动屏/TabBar/图标类修复必须明说是在 Web 验的还是 APK/真机验的，不许拿 Web 截图冒充真机修好。
5. 不在同一任务重复读未修改的同一个文件。

## 4. 架构地图与雷区

- `apps/api/app/` — FastAPI 模块（auth、couples、messages、mamai、diaries、status_cards、private_vent、room、monitoring）。修复隔离在目标模块内。
- `apps/api/alembic/` — 数据库迁移。**改或建迁移前先问。**
- `apps/mobile/src/theme/`、`src/components/` — 共享 token、玻璃组件、全局 UI，爆炸半径大。**修单页 bug 要动这里，先问。**尤其这三个：`src/components/ui/GlassSurface.tsx`、`src/components/FloatingTabBar.tsx`、`src/components/AppChrome.tsx`。
- `apps/mobile/plugins/`、`assets/` — Expo config plugins（深色启动屏、明文流量）和图标/字体。改完必须 `npx expo prebuild --platform android --clean` 并打 APK 验证；**改前先问。**
- `apps/mobile/src/app/`、`src/<feature>/` — Expo Router 页面和功能逻辑（mamai、messages、doll、room）。
- `knowledge/`、`infra/funasr/` — RAG 种子和自托管 ASR；做 App/UI 任务时不碰。

## 5. 上下文指针（相关时才读）

- `GLOSSARY.md` — 给新领域模型、API 字段、UI 概念命名前读。
- `docs/adr/` — 改架构、auth/同步契约、导航结构前读。
- `docs/handoffs/2026-11-23-v2.2-voice-diary-memories-handoff.md` — 改应用行为前读，定义现状、部署和上下文加载顺序。
- `docs/verification/`、`docs/handoffs/` — 复现历史回归或交接发布时读。

## 6. 项目约定

- Git hooks 在 `.githooks/`：pre-commit 快检（暂存的 Python 跑 ruff、移动端 TS/TSX 跑 typecheck），pre-push 全量验证（Windows 跑 `scripts/verify.ps1`，其他平台跑等价 7 步）。每个克隆启用一次：`git config core.hooksPath .githooks`。

- Issue 和规格是 `.scratch/<feature>/` 下的本地 Markdown，见 `docs/agents/issue-tracker.md`。
- Triage 标签用 `needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`，见 `docs/agents/triage-labels.md`。
- 单上下文仓库：根 `GLOSSARY.md` + `docs/adr/`，见 `docs/agents/domain.md`。
