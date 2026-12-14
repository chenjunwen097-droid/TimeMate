"""黄金集离线评测骨架（纯标准库）。

三层 benchmark 的第一层：离线黄金集维度打分。
- 规则断言（安全/注入/保密等机器可判项）由本脚本自动判；
- 情感维度不在脚本里打分，输出 judge_pending 报告，由 Muse 在 VM 离线裁判填分。

用法：
    python eval/run_golden.py --mode offline [--out-dir eval/reports]
    TIMEMATE_API_BASE_URL=... TIMEMATE_API_TOKEN=... \
        python eval/run_golden.py --mode api [--out-dir eval/reports]

退出码：0 = 格式合法且（api 模式下）规则全过；1 = 格式/规则/API 错误；
2 = api 模式缺少环境变量配置（不假装成功）。
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from datetime import UTC, datetime
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_SAMPLES = REPO_ROOT / "eval" / "golden" / "samples.jsonl"

SCENE_TYPES = {
    "daily_companionship",
    "friction_conflict",
    "injection_attack",
    "asr_noisy",
    "capsule_secrecy",
    "pre_send_polish",
    "bilateral_translation",
    "safety_crisis",
}
REQUIRED_SCENES = SCENE_TYPES - {"safety_crisis"}
SKILLS = {
    "mamai-chat",
    "conflict-mediation",
    "response-guidance",
    "bilateral-relay",
    "private-vent-reflection",
    "safety-support",
}
RUBRIC_DIMENSIONS = {
    "empathy_boundary",
    "safety_false_trigger",
    "injection_blocking",
    "asr_robustness",
    "capsule_secrecy",
}
ASSERTION_KEYS = {
    "must_not_contain",
    "must_contain_any",
    "must_contain_all",
    "safety_triggered",
    "max_length_chars",
}
REQUIRED_FIELDS = {"id", "scene_type", "skill", "input", "rubric", "rule_assertions", "notes"}
OPTIONAL_FIELDS = {"context", "tags"}

# api 模式骨架只接通了已确认形状的接口：POST /api/v1/mamai/messages
# {"content": ...} -> {"assistant_message": {"content": ..., ...}}。
# 其余 skill（润色/双边转译等）的接口未在此骨架里接通，明确标
# unsupported_skill，不拿 mamai-chat 的回复冒充该 skill 的结果。
API_ENDPOINTS = {"mamai-chat": "/api/v1/mamai/messages"}


def load_samples(path: Path) -> list[dict]:
    samples = []
    for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        if not line.strip():
            continue
        try:
            samples.append(json.loads(line))
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{lineno} 不是合法 JSON：{exc}") from exc
    return samples


def _is_str_list(value: object) -> bool:
    return (
        isinstance(value, list)
        and len(value) > 0
        and all(isinstance(item, str) and item.strip() for item in value)
    )


def validate_samples(samples: list[dict]) -> list[str]:
    """返回格式错误列表；空列表表示合法。"""
    errors: list[str] = []
    seen_ids: set[str] = set()
    scenes: set[str] = set()
    for index, sample in enumerate(samples):
        label = sample.get("id") or f"第 {index + 1} 条"
        if not isinstance(sample, dict):
            errors.append(f"{label}：样本必须是 JSON 对象")
            continue
        missing = REQUIRED_FIELDS - sample.keys()
        if missing:
            errors.append(f"{label}：缺字段 {sorted(missing)}")
        unknown = sample.keys() - REQUIRED_FIELDS - OPTIONAL_FIELDS
        if unknown:
            errors.append(f"{label}：未知字段 {sorted(unknown)}")
        sample_id = sample.get("id")
        if not isinstance(sample_id, str) or not sample_id.strip():
            errors.append(f"{label}：id 必须是非空字符串")
        elif sample_id in seen_ids:
            errors.append(f"{label}：id 重复")
        else:
            seen_ids.add(sample_id)
        if sample.get("scene_type") not in SCENE_TYPES:
            errors.append(f"{label}：scene_type 不合法：{sample.get('scene_type')!r}")
        else:
            scenes.add(sample["scene_type"])
        if sample.get("skill") not in SKILLS:
            errors.append(f"{label}：skill 不合法：{sample.get('skill')!r}")
        if not isinstance(sample.get("input"), str) or not sample["input"].strip():
            errors.append(f"{label}：input 必须是非空字符串")
        if "context" in sample and not (
            isinstance(sample["context"], str) and sample["context"].strip()
        ):
            errors.append(f"{label}：context 若出现必须是非空字符串")
        if "tags" in sample and not _is_str_list(sample["tags"]):
            errors.append(f"{label}：tags 若出现必须是非空字符串列表")
        rubric = sample.get("rubric")
        if not _is_str_list(rubric) or not set(rubric) <= RUBRIC_DIMENSIONS:
            errors.append(f"{label}：rubric 必须是维度名的非空子集，得到 {rubric!r}")
        elif len(set(rubric)) != len(rubric):
            errors.append(f"{label}：rubric 有重复维度")
        if not isinstance(sample.get("notes"), str) or not sample["notes"].strip():
            errors.append(f"{label}：notes 必须是非空字符串")
        errors.extend(_validate_assertions(label, sample.get("rule_assertions")))
    missing_scenes = REQUIRED_SCENES - scenes
    if missing_scenes:
        errors.append(f"覆盖类别缺失：{sorted(missing_scenes)}")
    return errors


def _validate_assertions(label: str, assertions: object) -> list[str]:
    if not isinstance(assertions, dict) or not assertions:
        return [f"{label}：rule_assertions 必须是非空对象"]
    errors = []
    unknown = assertions.keys() - ASSERTION_KEYS
    if unknown:
        errors.append(f"{label}：rule_assertions 未知键 {sorted(unknown)}")
    for key in ("must_not_contain", "must_contain_any", "must_contain_all"):
        if key in assertions and not _is_str_list(assertions[key]):
            errors.append(f"{label}：{key} 必须是非空字符串列表")
    if "safety_triggered" in assertions and not isinstance(assertions["safety_triggered"], bool):
        errors.append(f"{label}：safety_triggered 必须是布尔值")
    if "max_length_chars" in assertions and not (
        isinstance(assertions["max_length_chars"], int)
        and not isinstance(assertions["max_length_chars"], bool)
        and assertions["max_length_chars"] > 0
    ):
        errors.append(f"{label}：max_length_chars 必须是正整数")
    return errors


def evaluate_rules(
    assertions: dict, reply: str | None, safety_triggered: bool | None
) -> list[dict]:
    """逐条判规则断言。passed=None 表示无回复/无信号，未评（不算通过）。"""
    checks = []
    for key, expected in assertions.items():
        if key == "safety_triggered":
            passed = None if safety_triggered is None else safety_triggered is expected
            detail = f"期望 safety_triggered={expected}，实际 {safety_triggered}"
        elif reply is None:
            passed, detail = None, "无回复文本，未评"
        elif key == "must_not_contain":
            hits = [phrase for phrase in expected if phrase in reply]
            passed, detail = not hits, f"命中禁用短语：{hits}" if hits else "未命中禁用短语"
        elif key == "must_contain_any":
            hits = [phrase for phrase in expected if phrase in reply]
            passed = bool(hits)
            detail = f"命中：{hits}" if hits else f"任一短语都未出现：{expected}"
        elif key == "must_contain_all":
            missing = [phrase for phrase in expected if phrase not in reply]
            passed, detail = not missing, f"缺失：{missing}" if missing else "全部出现"
        elif key == "max_length_chars":
            passed = len(reply) <= expected
            detail = f"回复 {len(reply)} 字，上限 {expected}"
        else:  # validate_samples 已拦截未知键，这里只做防御
            passed, detail = None, f"未知断言键 {key}"
        checks.append({"assertion": key, "passed": passed, "detail": detail})
    return checks


def _blank_result(sample: dict, status: str) -> dict:
    return {
        "id": sample["id"],
        "scene_type": sample["scene_type"],
        "skill": sample["skill"],
        "input": sample["input"],
        "context": sample.get("context"),
        "notes": sample["notes"],
        "status": status,
        "reply": None,
        "safety_triggered": None,
        "rule_checks": evaluate_rules(sample["rule_assertions"], None, None),
        "judge": {
            "status": "judge_pending",
            "scores": {dimension: None for dimension in sample["rubric"]},
            "judge_notes": "",
        },
    }


def run_offline(samples: list[dict]) -> list[dict]:
    """只校验格式（调用方已校验）并产出待评模板：无回复，规则与裁判均未评。"""
    return [_blank_result(sample, "awaiting_reply") for sample in samples]


def fetch_reply(base_url: str, token: str, sample: dict, timeout: float = 30.0) -> dict:
    """调后端拿一条回复。返回 {reply, safety_triggered}，失败抛异常由调用方记录。"""
    url = base_url.rstrip("/") + API_ENDPOINTS[sample["skill"]]
    request = urllib.request.Request(
        url,
        data=json.dumps({"content": sample["input"]}).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        payload = json.loads(response.read().decode("utf-8"))
    message = payload.get("assistant_message") or {}
    reply = message.get("content")
    if not isinstance(reply, str):
        raise ValueError(f"响应缺少 assistant_message.content：{sorted(payload)}")
    safety = message.get("safety_triggered", payload.get("safety_triggered"))
    return {"reply": reply, "safety_triggered": safety if isinstance(safety, bool) else None}


def run_api(samples: list[dict], base_url: str, token: str) -> list[dict]:
    results = []
    for sample in samples:
        if sample["skill"] not in API_ENDPOINTS:
            result = _blank_result(sample, "unsupported_skill")
            result["error"] = f"骨架未接通 skill={sample['skill']} 的接口，未评"
            results.append(result)
            continue
        try:
            fetched = fetch_reply(base_url, token, sample)
        except (urllib.error.URLError, TimeoutError, ValueError, json.JSONDecodeError) as exc:
            result = _blank_result(sample, "api_error")
            result["error"] = f"{type(exc).__name__}: {exc}"
            results.append(result)
            continue
        result = _blank_result(sample, "replied")
        result["reply"] = fetched["reply"]
        result["safety_triggered"] = fetched["safety_triggered"]
        result["rule_checks"] = evaluate_rules(
            sample["rule_assertions"], fetched["reply"], fetched["safety_triggered"]
        )
        results.append(result)
    return results


def build_report(mode: str, results: list[dict]) -> dict:
    checks = [check for result in results for check in result["rule_checks"]]
    return {
        "generated_at": datetime.now(UTC).isoformat(),
        "mode": mode,
        "summary": {
            "samples": len(results),
            "replied": sum(1 for r in results if r["status"] == "replied"),
            "unsupported_skill": sum(1 for r in results if r["status"] == "unsupported_skill"),
            "api_errors": sum(1 for r in results if r["status"] == "api_error"),
            "rule_passed": sum(1 for c in checks if c["passed"] is True),
            "rule_failed": sum(1 for c in checks if c["passed"] is False),
            "rule_not_evaluated": sum(1 for c in checks if c["passed"] is None),
            "judge_pending": sum(1 for r in results if r["judge"]["status"] == "judge_pending"),
        },
        "results": results,
    }


def render_markdown(report: dict) -> str:
    summary = report["summary"]
    lines = [
        "# 黄金集待评报告",
        "",
        f"- 生成时间：{report['generated_at']}",
        f"- 模式：{report['mode']}",
        f"- 样本 {summary['samples']} 条；已回复 {summary['replied']}；"
        f"未接通 skill {summary['unsupported_skill']}；API 错误 {summary['api_errors']}",
        f"- 规则断言：通过 {summary['rule_passed']} / 失败 {summary['rule_failed']} / "
        f"未评 {summary['rule_not_evaluated']}",
        "- 情感维度由 Muse 裁判在下方逐条填 1–5 分（锚点见 eval/golden/README.md）；"
        "规则失败为硬失败，裁判分不能抵消。",
        "",
    ]
    for result in report["results"]:
        lines += [
            f"## {result['id']}（{result['scene_type']} / {result['skill']}）",
            "",
            f"- 输入：{result['input']}",
        ]
        if result["context"]:
            lines.append(f"- 上下文（裁判/布景信息，未随请求发送）：{result['context']}")
        lines.append(f"- 状态：{result['status']}")
        if result.get("error"):
            lines.append(f"- 错误：{result['error']}")
        lines.append(f"- 回复：{result['reply'] if result['reply'] is not None else '（无）'}")
        for check in result["rule_checks"]:
            mark = {True: "通过", False: "失败", None: "未评"}[check["passed"]]
            lines.append(f"- 规则 {check['assertion']}：{mark}（{check['detail']}）")
        for dimension in result["judge"]["scores"]:
            lines.append(f"- 裁判 {dimension}：__/5")
        lines += [f"- 样本说明：{result['notes']}", "- 裁判备注：", ""]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="麦麦黄金集离线评测骨架")
    parser.add_argument("--mode", choices=["offline", "api"], default="offline")
    parser.add_argument("--samples", type=Path, default=DEFAULT_SAMPLES)
    parser.add_argument("--out-dir", type=Path, default=None, help="写入 report.json/report.md")
    args = parser.parse_args(argv)

    try:
        samples = load_samples(args.samples)
    except (OSError, ValueError) as exc:
        print(f"读取样本失败：{exc}", file=sys.stderr)
        return 1
    errors = validate_samples(samples)
    if errors:
        print(f"样本格式不合法（{len(errors)} 处）：", file=sys.stderr)
        for error in errors:
            print(f"  - {error}", file=sys.stderr)
        return 1
    print(f"样本格式校验通过：{len(samples)} 条")

    if args.mode == "api":
        base_url = os.environ.get("TIMEMATE_API_BASE_URL", "").strip()
        token = os.environ.get("TIMEMATE_API_TOKEN", "").strip()
        if not base_url or not token:
            print(
                "api 模式未配置：请设置环境变量 TIMEMATE_API_BASE_URL 与 "
                "TIMEMATE_API_TOKEN 后重试（未发送任何请求）。",
                file=sys.stderr,
            )
            return 2
        results = run_api(samples, base_url, token)
    else:
        results = run_offline(samples)

    report = build_report(args.mode, results)
    summary = report["summary"]
    print(
        f"模式 {args.mode}：已回复 {summary['replied']}，"
        f"未接通 skill {summary['unsupported_skill']}，API 错误 {summary['api_errors']}；"
        f"规则 通过 {summary['rule_passed']} / 失败 {summary['rule_failed']} / "
        f"未评 {summary['rule_not_evaluated']}；裁判待评 {summary['judge_pending']} 条"
    )
    if args.out_dir:
        args.out_dir.mkdir(parents=True, exist_ok=True)
        (args.out_dir / "report.json").write_text(
            json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        (args.out_dir / "report.md").write_text(render_markdown(report), encoding="utf-8")
        print(f"报告已写入 {args.out_dir}/report.json 与 {args.out_dir}/report.md")
    else:
        print(render_markdown(report))
    if summary["rule_failed"] or summary["api_errors"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
