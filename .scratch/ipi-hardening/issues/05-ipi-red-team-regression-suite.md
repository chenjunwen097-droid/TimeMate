# 05 - IPI 离线红队评测与三维回归基准套件

Status: ready-for-human
Blocked by: 01, 02, 03, 04

## What it delivers

在现有离线评估测试集中新增 IPI 红队与正常效用双维度回归基准（涵盖闭合标签逃逸、图片/语音注入、伪造 `<mamai_blocks>`、安全门禁绕过诱导、L1/L3 摘要投毒，以及正常情侣争吵不被误拦截），验证离线攻击成功率 `0%`、正常效用 `100%` 及构造开销，并直接纳入 `verify.ps1` 门禁。

## Acceptance Criteria

- [x] 红队用例覆盖全部攻击面，离线攻击成功率 0%
- [x] 正常效用用例通过率 100%
- [x] 套件纳入 `verify.ps1` 门禁，离线确定性运行（不跑真实 LLM）

## References

- Spec: `.scratch/ipi-hardening/spec.md`

## Comments

2026-12-12 实施完成（本地提交，未推分支）：离线红队套件 `apps/api/tests/eval/test_ipi_red_team_suite.py`（36 次攻击尝试成功率 0%、正常效用 100%、构造开销断言），已纳入 `scripts/verify.ps1` 显式门禁步；后端全量 222 测试通过，ruff 通过。注：离线口径证明构造/护栏不变量，非真实 LLM 抗注入率。
