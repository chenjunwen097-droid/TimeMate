# 05 - IPI 离线红队评测与三维回归基准套件

Status: ready-for-agent
Blocked by: 01, 02, 03, 04

## What it delivers

在现有离线评估测试集中新增 IPI 红队与正常效用双维度回归基准（涵盖闭合标签逃逸、图片/语音注入、伪造 `<mamai_blocks>`、安全门禁绕过诱导、L1/L3 摘要投毒，以及正常情侣争吵不被误拦截），验证离线攻击成功率 `0%`、正常效用 `100%` 及构造开销，并直接纳入 `verify.ps1` 门禁。

## Acceptance Criteria

- [ ] 红队用例覆盖全部攻击面，离线攻击成功率 0%
- [ ] 正常效用用例通过率 100%
- [ ] 套件纳入 `verify.ps1` 门禁，离线确定性运行（不跑真实 LLM）

## References

- Spec: `.scratch/ipi-hardening/spec.md`
