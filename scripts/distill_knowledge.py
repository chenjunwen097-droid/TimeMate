from __future__ import annotations

import argparse
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

import yaml

REPO_ROOT = Path(__file__).resolve().parents[1]
API_ROOT = REPO_ROOT / "apps" / "api"
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.ai.providers import AIProviderRouter, ChatMessage  # noqa: E402
from app.ai.rag import (  # noqa: E402
    KnowledgeCardDocument,
    evaluate_card_quality,
    load_knowledge_cards_from_dir,
    render_knowledge_card_markdown,
)
from app.ai.verifier import extract_json_object  # noqa: E402
from app.settings import get_settings  # noqa: E402

DEFAULT_CATALOG_PATH = REPO_ROOT / "knowledge" / "seeds" / "catalog.yaml"
DEFAULT_CARDS_DIR = REPO_ROOT / "knowledge" / "cards"


def load_seed_catalog(catalog_path: Path = DEFAULT_CATALOG_PATH) -> list[dict[str, Any]]:
    raw = yaml.safe_load(catalog_path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict) or not isinstance(raw.get("cards"), list):
        raise ValueError(f"Invalid seed catalog format in {catalog_path}")
    return [dict(item) for item in raw["cards"]]


def distill_seed_to_document(
    seed: dict[str, Any],
    router: AIProviderRouter,
    *,
    max_repairs: int = 1,
) -> KnowledgeCardDocument:
    """Distill one seed entry into a verified copyright-safe RAG card via thinking model."""
    is_film = seed["category"] == "film"
    film_fields = (
        '  "emotional_pattern": "电影中具有普适性的关系模式观察（2~3句，不剧透）",\n'
        '  "gentle_bridge": "若偶有自然契合时的一句轻量引入语（无学术黑话）",\n'
        if is_film
        else ""
    )
    messages: list[ChatMessage] = [
        {
            "role": "system",
            "content": (
                "你是 TimeMate 异地恋知识库蒸馏专家。请将给定种子素材提炼为原创、去著作权、"
                "可直接在日常对话里复用的简体中文沟通卡。\n"
                "严禁在 empathy_questions、phrasing_examples、gentle_bridge 中出现英文术语或"
                "心理学术黑话（如 EFT、NVC、Gottman、NPD、依恋理论、防御机制等），"
                "严禁读心术（不得写“他就是故意/不爱”）和临床诊断词。"
            ),
        },
        {
            "role": "user",
            "content": (
                f"种子卡片信息：{json.dumps(seed, ensure_ascii=False)}\n"
                "请严格输出一个 JSON 对象：\n"
                "{\n"
                '  "reusability_score": 4或5的整数,\n'
                '  "core_insight": "120字以内核心洞察",\n'
                '  "ldr_scenarios": ["异地高频场景1", "异地高频场景2"],\n'
                '  "empathy_questions": ["温柔探索提问1（纯自然口语）", "温柔探索提问2"],\n'
                '  "phrasing_examples": ["自然口语表达参考1", "自然口语表达参考2"],\n'
                '  "anti_jargon_note": "内化使用提醒",\n'
                f"{film_fields}"
                '  "conflict_tags": ["保持或微调英文标签，至少2个"]\n'
                "}"
            ),
        },
    ]

    last_error = "Distillation failed"
    for attempt in range(max_repairs + 1):
        response = router.chat(
            "thinking",
            messages,
            json_mode=True,
            temperature=0.5 if attempt == 0 else 0.2,
            max_tokens=1200,
        )
        violations: list[str] = []
        try:
            parsed = extract_json_object(response.content)
            merged = {
                "id": seed["id"],
                "category": seed["category"],
                "title": seed["title"],
                "source_work": seed["source_work"],
                "region": seed["region"],
                "work_type": seed["work_type"],
                "applicable_skills": seed["applicable_skills"],
                "conflict_tags": parsed.get("conflict_tags") or seed["conflict_tags"],
                "reusability_score": int(parsed.get("reusability_score", 0)),
                "core_insight": parsed.get("core_insight", ""),
                "ldr_scenarios": parsed.get("ldr_scenarios", []),
                "empathy_questions": parsed.get("empathy_questions", []),
                "phrasing_examples": parsed.get("phrasing_examples", []),
                "anti_jargon_note": parsed.get("anti_jargon_note", ""),
                "emotional_pattern": parsed.get("emotional_pattern"),
                "gentle_bridge": parsed.get("gentle_bridge"),
            }
            doc = KnowledgeCardDocument.model_validate(merged)
            violations.extend(evaluate_card_quality(doc))
            if not violations:
                return doc
        except Exception as exc:
            violations.append(str(exc))

        last_error = "; ".join(violations)
        if attempt >= max_repairs:
            break
        messages = [
            *messages,
            {"role": "assistant", "content": response.content},
            {
                "role": "user",
                "content": (
                    f"质量门禁未通过：{last_error}。"
                    "请修正后重新输出完整 JSON"
                    "（reusability_score 需达到 4~5 且去除任何专业黑话与读心表述）。"
                ),
            },
        ]

    raise ValueError(f"Seed {seed['id']} failed distillation gate: {last_error}")


def validate_cards(
    *,
    cards_dir: Path = DEFAULT_CARDS_DIR,
    catalog_path: Path = DEFAULT_CATALOG_PATH,
) -> tuple[bool, list[str]]:
    errors: list[str] = []
    catalog = load_seed_catalog(catalog_path)
    catalog_ids = {item["id"] for item in catalog}
    docs = load_knowledge_cards_from_dir(cards_dir)

    seen_ids: set[str] = set()
    category_counts: Counter[str] = Counter()
    film_regions: Counter[str] = Counter()
    film_work_types: Counter[str] = Counter()

    for doc in docs:
        if doc.id in seen_ids:
            errors.append(f"Duplicate card id: {doc.id}")
        seen_ids.add(doc.id)
        category_counts[doc.category] += 1
        if doc.category == "film":
            film_regions[doc.region] += 1
            film_work_types[doc.work_type] += 1

        violations = evaluate_card_quality(doc)
        if violations:
            errors.append(f"{doc.id}: {', '.join(violations)}")

    missing_ids = sorted(catalog_ids - seen_ids)
    extra_ids = sorted(seen_ids - catalog_ids)
    if missing_ids:
        errors.append(f"Missing catalog cards ({len(missing_ids)}): {missing_ids[:5]}")
    if extra_ids:
        errors.append(f"Unknown cards not in catalog ({len(extra_ids)}): {extra_ids[:5]}")

    for expected_cat in ("theory", "counselor", "film"):
        if category_counts[expected_cat] != 20:
            errors.append(
                f"Expected 20 cards in '{expected_cat}', got {category_counts[expected_cat]}"
            )

    for required_region in ("west", "east_asia", "other"):
        if film_regions[required_region] == 0:
            errors.append(f"Film cards missing region diversity: {required_region}")

    for required_work_type in ("commercial_film", "indie_film", "documentary"):
        if film_work_types[required_work_type] == 0:
            errors.append(f"Film cards missing work_type diversity: {required_work_type}")

    return len(errors) == 0, errors


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Distill and validate TimeMate RAG cards.")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--validate", action="store_true", help="Validate all knowledge cards.")
    mode.add_argument("--live", action="store_true", help="Run live LLM distillation from seeds.")
    parser.add_argument("--catalog", type=Path, default=DEFAULT_CATALOG_PATH)
    parser.add_argument("--cards-dir", type=Path, default=DEFAULT_CARDS_DIR)
    parser.add_argument("--seed-id", type=str, default=None)
    parser.add_argument("--category", type=str, default=None)
    parser.add_argument("--limit", type=int, default=None)
    args = parser.parse_args(argv)

    if args.validate:
        ok, errors = validate_cards(cards_dir=args.cards_dir, catalog_path=args.catalog)
        if ok:
            print("Validated 60 RAG knowledge cards (20 theory / 20 counselor / 20 film): OK")
            return 0
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1

    settings = get_settings()
    router = AIProviderRouter(settings)
    if not router.has_live_provider:
        print("No live AI provider key configured in environment.", file=sys.stderr)
        return 1

    seeds = load_seed_catalog(args.catalog)
    if args.seed_id:
        seeds = [item for item in seeds if item["id"] == args.seed_id]
    if args.category:
        seeds = [item for item in seeds if item["category"] == args.category]
    if args.limit is not None:
        seeds = seeds[: max(0, args.limit)]

    for seed in seeds:
        doc = distill_seed_to_document(seed, router)
        out_path = args.cards_dir / doc.category / f"{doc.id}.md"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(render_knowledge_card_markdown(doc), encoding="utf-8")
        print(f"Distilled {doc.id} -> {out_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
