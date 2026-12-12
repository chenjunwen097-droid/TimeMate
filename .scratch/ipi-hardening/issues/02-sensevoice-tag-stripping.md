# 02 - SenseVoice 控制标签防御性剥离

Status: ready-for-human
Blocked by: None (can start immediately)

## What it delivers

在 `FunAsrSpeechToTextProvider` 入口防御性剥离 `<|...|>` 等 SenseVoice 富文本控制标签，确保即使上游推理参数变更，原始控制令牌也不会泄漏到转写文本或后续 Prompt 中，同时完整保留正常中文与多语种标点表达；附带对应 STT 单元测试与边界测试。

## Acceptance Criteria

- [x] 语言/情绪/事件/ITN 控制标签（如 `<|zh|>`、`<|HAPPY|>`、`<|Speech|>`、`<|withitn|>`）在返回 `TranscriptResult` 前被剥离
- [x] 正常中文、多语种文本与标点完整保留
- [x] 剥离后为空的转写仍按空转写报错，不返回空文本
- [x] STT 单元与边界测试通过

## References

- Spec: `.scratch/ipi-hardening/spec.md`
- Research: `docs/research/sensevoice-and-feedback-signals.md`

## Comments

2026-12-12 实施完成（本地提交，未推分支）：红测试先行，后端全量 208 测试通过，ruff check 与 format 检查通过。
