# 03 - 多模态 Safety Event 门禁加固与懒转写/图片补检

Status: ready-for-human
Blocked by: 01 - 上下文指令-数据权限分离与无损定界符转义

## What it delivers

将 `verify_safety_event` 改为只读数据封装与严格 JSON 输出（解析失败或疑似注入时 Fail-Closed 判定为 RISK）；扩展 `MonitoringService` 安全门禁同时覆盖正文、`transcript` 与 `caption`；并在双方已开启 Agent Monitoring Consent 时，为聊天语音懒转写和图片首次描述补充私有 Safety Event 校验（保持 Private Vent 依 ADR-0015 不介入）。

## Acceptance Criteria

- [x] `verify_safety_event` 输入按只读数据封装，输出严格 JSON verdict，异常 Fail-Closed 为 RISK
- [x] 门禁覆盖 content、transcript、caption 三路
- [x] 懒转写与图片首次描述在双方授权时补检，无授权不触发，Private Vent 不介入
- [x] 补检不重复触发同一消息的 Safety Event

## References

- Spec: `.scratch/ipi-hardening/spec.md`
- ADR: `docs/adr/0020-untrusted-partner-and-multimodal-context-boundaries.md`

## Comments

2026-12-12 实施完成（本地提交，未推分支）：红测试先行，后端全量 215 测试通过，ruff check 与 format 检查通过。
