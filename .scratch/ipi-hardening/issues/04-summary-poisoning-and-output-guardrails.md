# 04 - L1/L3 摘要防持久化投毒与输出越界护栏扩展

Status: ready-for-human
Blocked by: 01 - 上下文指令-数据权限分离与无损定界符转义

## What it delivers

为 `compact_episode`（L1）与 `sentinel-eval`（L3）的 `rolling_summary` 加入写入前/注入前净化契约（拦截控制标签与命令式元指令并安全回退至确定性摘要模板）；同时扩展 `validate_safe_output` 与 `sanitize_stream_sentence` 检测系统提示词泄露及“声称已代发消息给伴侣”的越界输出，覆盖纯文本、流式分句与 `<mamai_blocks>`（含 `draft_cards`）。

## Acceptance Criteria

- [x] L1/L3 摘要写入前与注入前净化，命中回退确定性模板
- [x] 输出护栏拦截系统提示词/宪法泄露与虚假代发声称，覆盖纯文本、流式分句、`<mamai_blocks>`
- [x] 正常中文摘要与回复零误伤（效用断言）

## References

- Spec: `.scratch/ipi-hardening/spec.md`
- ADR: `docs/adr/0020-untrusted-partner-and-multimodal-context-boundaries.md`

## Comments

2026-12-12 实施完成（本地提交，未推分支）：红测试先行，后端全量 215 测试通过，ruff check 与 format 检查通过。
