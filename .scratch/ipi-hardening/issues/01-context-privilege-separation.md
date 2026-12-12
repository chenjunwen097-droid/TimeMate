# 01 - 上下文指令-数据权限分离与无损定界符转义

Status: ready-for-human
Blocked by: None (can start immediately)

## What it delivers

在上下文构造入口把所有不可信伴侣消息、Couple Conversation、Authorized Conversation 窗口、语音转写与图片描述降级出 `system`（统一并入 `user` 侧只读数据块），更新 `SHARED_SAFETY_CONSTITUTION` 声明非可执行边界，并在 `build_messages` 与 `ResponseGuidanceService` 入口完成无损定界符转义；覆盖全部四种麦麦角色模式的契约与正常效用测试。

## Acceptance Criteria

- [x] 不可信伴侣消息、授权窗口、双边上下文、转写与图片描述不出现在任何 `role: "system"` 消息中
- [x] `system` 只保留宪法、角色信封、技能指令、可信 RAG 卡、L2 记忆与（待 04 净化的）L1/L3 摘要
- [x] 结构定界符（XML 式标签、`<mamai_blocks>`、SenseVoice `<|...|>`）在不可信输入中被中和，普通中文原话与标点无损保留
- [x] 无 `user_input` 的技能（如 response-guidance）合成一条 user 请求消息承载数据块
- [x] 四种角色模式（private_companion / response_coach / bilateral_relay / neutral_observer）契约与正常吵架效用断言通过

## References

- Spec: `.scratch/ipi-hardening/spec.md`
- ADR: `docs/adr/0020-untrusted-partner-and-multimodal-context-boundaries.md`

## Comments

2026-12-12 实施完成（本地提交，未推分支）：红测试先行，后端全量 208 测试通过，ruff check 与 format 检查通过。
