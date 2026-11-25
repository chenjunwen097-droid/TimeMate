## Agent skills

### Issue tracker

Issues and specs live as local Markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Use the canonical strings `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, and `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository using the root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.

### Current handoff

Before changing application behavior, read `docs/handoffs/2026-11-23-v2.2-voice-diary-memories-handoff.md`; it defines the current state, deployment details, and context-loading order.

## Debugging Guardrails

- 不要在同一任务中重复读取未发生修改的同一个文件。
- 如果连续 2 次修改仍未解决同一个报错，立即停止修改代码，列出当前已排除的原因、新的假设以及需要补充的日志位置，向用户确认后再继续。
- 修复前先确认最小复现步骤，每次只改动一个变量并运行验证。
