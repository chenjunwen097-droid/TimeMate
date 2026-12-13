from __future__ import annotations

import hashlib
import json
import math
import re
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import yaml
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select, text
from sqlalchemy.orm import Session, sessionmaker

from app.ai.providers import AIProviderRouter
from app.ai.verifier import contains_clinical_diagnosis
from app.models.knowledge_card import KnowledgeCard, format_pgvector
from app.providers.text_analysis import contains_hidden_intent_claim

EMBEDDING_DIMENSIONS = 1024
RRF_K = 60
FILM_COOLDOWN_TURNS = 8

VALID_CATEGORIES: tuple[str, ...] = ("theory", "counselor", "film", "antipattern")
VALID_REGIONS: tuple[str, ...] = ("west", "east_asia", "other", "general")
VALID_WORK_TYPES: tuple[str, ...] = (
    "book",
    "clinical_framework",
    "commercial_film",
    "indie_film",
    "documentary",
)
VALID_SKILLS: tuple[str, ...] = (
    "mamai-chat",
    "private-vent-reflection",
    "response-guidance",
    "conflict-mediation",
)

_USER_PHRASING_JARGON_RE = re.compile(
    r"Four Horsemen|Softened Start-Up|Pursue-Withdraw|Deactivating|Protest Behavior|"
    r"Transactional Analysis|Emotional Flooding|Bids for Connection|Earned Security|"
    r"\bNVC\b|\bEFT\b|\bGottman\b|\bNPD\b|\bBPD\b|\bPTSD\b|"
    r"依恋理论|认知失调|防御机制|沟通分析|非暴力沟通|客体关系|投射性认同|自我分化",
    re.IGNORECASE,
)

_KEYWORD_TO_TAGS: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (
        ("没回", "不回", "失联", "消失", "已读不回", "半天不回", "忙完", "等消息"),
        ("silence_delay", "unannounced_disappearance", "anxious_protest", "attachment_security"),
    ),
    (
        ("冷战", "拉黑", "冷暴力", "筑墙", "沉默", "躲起来", "不说话", "冷静"),
        ("stonewalling", "cooldown", "pursue_withdraw", "avoidant_space"),
    ),
    (
        ("反话", "阴阳", "不用管我", "随便你", "挺好的", "你忙吧", "无所谓"),
        ("sarcasm", "reverse_speech", "protest_behavior", "primary_emotion"),
    ),
    (
        ("爽约", "放鸽子", "取消", "泡汤", "改期", "没见成", "见面"),
        ("plan_cancellation", "disappointment", "expectation_gap"),
    ),
    (
        ("吃醋", "异性", "聚会", "同事", "边界", "安全感", "晚归", "前任"),
        ("jealousy", "social_boundary", "trust_repair", "attachment_security"),
    ),
    (
        ("分享欲", "敷衍", "哦", "嗯", "长篇", "没共鸣", "接不住"),
        ("asymmetric_sharing", "bid_for_connection", "care_mismatch"),
    ),
    (
        ("翻旧账", "以前", "上次", "每次都", "总是", "老是"),
        ("past_grievances", "hidden_dream", "criticism_defensiveness"),
    ),
    (
        ("道歉", "对不起", "但是", "认错", "台阶", "和好", "破冰"),
        ("apology_repair", "repair_attempt", "icebreaking"),
    ),
    (
        ("语气", "句号", "表情", "文字", "冷漠", "误会", "误读"),
        ("text_tone", "mind_reading", "soft_startup"),
    ),
    (
        ("加班", "好累", "疲惫", "下班", "耗竭", "没精力", "太忙"),
        ("exhausted_after_work", "cooldown", "avoidant_space", "silence_delay"),
    ),
    (
        ("讲道理", "建议", "给方案", "直男", "抱抱", "只想要安慰", "共情"),
        ("advice_vs_empathy", "primary_emotion", "care_mismatch"),
    ),
    (
        ("未来", "规划", "什么时候结束异地", "结婚", "没盼头", "焦虑", "不确定"),
        ("future_uncertainty", "hidden_dream", "autonomy_closeness"),
    ),
    (
        ("礼物", "纪念日", "花钱", "仪式感", "生日", "付出"),
        ("gift_expectation", "care_mismatch", "implicit_sacrifice"),
    ),
    (
        ("父母", "家里", "催婚", "原生家庭", "长辈", "彩礼"),
        ("family_pressure", "external_stress", "autonomy_closeness"),
    ),
    (
        ("委屈", "顺着", "忍着", "讨好", "不敢说", "牺牲"),
        ("forced_compliance", "implicit_sacrifice", "soft_startup"),
    ),
    (
        ("深夜", "半夜", "凌晨", "睡不着", "吵起来", "情绪失控", "崩溃"),
        ("late_night_argument", "emotional_flooding", "cooldown"),
    ),
    (
        ("别人家", "攀比", "羡慕", "对比"),
        ("comparing_couples", "criticism_defensiveness", "primary_emotion"),
    ),
    (
        ("生病", "发烧", "医院", "难受", "没人照顾", "无力"),
        ("sick_at_distance", "attachment_security", "care_mismatch"),
    ),
    (
        ("谢谢", "感动", "夸", "感恩", "小确幸", "温柔"),
        ("gratitude", "positive_mirroring", "bid_for_connection"),
    ),
    (
        ("指责", "批评", "防卫", "吵架", "说教", "赌气"),
        ("criticism_defensiveness", "soft_startup", "adult_ego"),
    ),
    (
        ("怀疑", "不爱", "不在乎", "故意", "冷落", "猜"),
        ("mind_reading", "anxious_protest", "attachment_security"),
    ),
)

_STOP_BIGRAMS = frozenset(
    {"我们", "你们", "他们", "这个", "那个", "什么", "怎么", "为什么", "就是"}
)


class KnowledgeCardDocument(BaseModel):
    id: str = Field(min_length=3, max_length=120)
    category: Literal["theory", "counselor", "film", "antipattern"]
    title: str = Field(min_length=2, max_length=200)
    source_work: str = Field(min_length=2, max_length=200)
    region: Literal["west", "east_asia", "other", "general"]
    work_type: Literal["book", "clinical_framework", "commercial_film", "indie_film", "documentary"]
    conflict_tags: list[str] = Field(min_length=1)
    applicable_skills: list[str] = Field(min_length=1)
    reusability_score: int = Field(ge=1, le=5)
    core_insight: str = Field(min_length=10)
    ldr_scenarios: list[str] = Field(min_length=1)
    empathy_questions: list[str] = Field(min_length=1)
    phrasing_examples: list[str] = Field(min_length=1)
    anti_jargon_note: str = Field(min_length=4)
    emotional_pattern: str | None = None
    gentle_bridge: str | None = None

    @field_validator("applicable_skills")
    @classmethod
    def _validate_skills(cls, values: list[str]) -> list[str]:
        invalid = [item for item in values if item not in VALID_SKILLS]
        if invalid:
            raise ValueError(f"Unsupported applicable_skills: {invalid}")
        return list(dict.fromkeys(values))

    @field_validator("conflict_tags")
    @classmethod
    def _normalize_tags(cls, values: list[str]) -> list[str]:
        return [item.strip() for item in values if item.strip()]

    def to_card_payload(self) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "core_insight": self.core_insight.strip(),
            "ldr_scenarios": [item.strip() for item in self.ldr_scenarios if item.strip()],
            "empathy_questions": [item.strip() for item in self.empathy_questions if item.strip()],
            "phrasing_examples": [item.strip() for item in self.phrasing_examples if item.strip()],
            "anti_jargon_note": self.anti_jargon_note.strip(),
        }
        if self.emotional_pattern:
            payload["emotional_pattern"] = self.emotional_pattern.strip()
        if self.gentle_bridge:
            payload["gentle_bridge"] = self.gentle_bridge.strip()
        return payload

    def build_search_text(self) -> str:
        parts = [
            self.title.strip(),
            self.source_work.strip(),
            " ".join(self.conflict_tags),
            self.core_insight.strip(),
            " ".join(self.ldr_scenarios),
            " ".join(self.empathy_questions),
            " ".join(self.phrasing_examples),
        ]
        if self.emotional_pattern:
            parts.append(self.emotional_pattern.strip())
        if self.gentle_bridge:
            parts.append(self.gentle_bridge.strip())
        return "\n".join(part for part in parts if part)

    def compute_content_hash(self) -> str:
        canonical = json.dumps(
            {
                "id": self.id,
                "category": self.category,
                "title": self.title,
                "source_work": self.source_work,
                "region": self.region,
                "work_type": self.work_type,
                "conflict_tags": self.conflict_tags,
                "applicable_skills": self.applicable_skills,
                "reusability_score": self.reusability_score,
                "payload": self.to_card_payload(),
            },
            ensure_ascii=False,
            sort_keys=True,
        )
        return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def evaluate_card_quality(doc: KnowledgeCardDocument) -> list[str]:
    """Deterministic Reusability & Anti-Jargon Gate for RAG knowledge cards."""
    violations: list[str] = []
    if doc.reusability_score < 4:
        violations.append(f"reusability_score={doc.reusability_score} < 4")
    if len(doc.conflict_tags) < 2:
        violations.append("conflict_tags must contain at least 2 tags")
    if len(doc.ldr_scenarios) < 2:
        violations.append("ldr_scenarios must contain at least 2 scenarios")
    if len(doc.empathy_questions) < 2:
        violations.append("empathy_questions must contain at least 2 questions")
    if len(doc.phrasing_examples) < 2:
        violations.append("phrasing_examples must contain at least 2 examples")
    if len(doc.core_insight.strip()) > 400:
        violations.append("core_insight exceeds 400 characters")
    if any(len(item.strip()) > 160 for item in doc.phrasing_examples):
        violations.append("phrasing_examples entry exceeds 160 characters")

    if doc.category == "film":
        if not (doc.emotional_pattern and doc.emotional_pattern.strip()):
            violations.append("film card requires emotional_pattern")
        if not (doc.gentle_bridge and doc.gentle_bridge.strip()):
            violations.append("film card requires gentle_bridge")

    all_texts = [
        doc.core_insight,
        doc.anti_jargon_note,
        *doc.ldr_scenarios,
        *doc.empathy_questions,
        *doc.phrasing_examples,
        *(item for item in (doc.emotional_pattern, doc.gentle_bridge) if item),
    ]
    for text_item in all_texts:
        if contains_clinical_diagnosis(text_item):
            violations.append("contains clinical diagnosis label")
        if contains_hidden_intent_claim(text_item):
            violations.append("contains hidden intent certainty claim (mind reading)")

    user_facing = [
        *doc.empathy_questions,
        *doc.phrasing_examples,
        *(item for item in (doc.gentle_bridge,) if item),
    ]
    for item in user_facing:
        match = _USER_PHRASING_JARGON_RE.search(item)
        if match:
            violations.append(f"user-facing phrasing contains academic jargon: {match.group(0)}")

    return list(dict.fromkeys(violations))


def render_knowledge_card_markdown(doc: KnowledgeCardDocument) -> str:
    frontmatter = {
        "id": doc.id,
        "category": doc.category,
        "title": doc.title,
        "source_work": doc.source_work,
        "region": doc.region,
        "work_type": doc.work_type,
        "conflict_tags": doc.conflict_tags,
        "applicable_skills": doc.applicable_skills,
        "reusability_score": doc.reusability_score,
    }
    yaml_text = yaml.safe_dump(frontmatter, allow_unicode=True, sort_keys=False).strip()
    lines = [
        "---",
        yaml_text,
        "---",
        "",
        f"# {doc.title}",
        "",
        "## 核心洞察",
        doc.core_insight.strip(),
        "",
        "## 异地高频触发场景",
        *[f"- {item.strip()}" for item in doc.ldr_scenarios],
        "",
        "## 温柔探索提问",
        *[f"- {item.strip()}" for item in doc.empathy_questions],
        "",
        "## 自然表达参考",
        *[f"- {item.strip()}" for item in doc.phrasing_examples],
        "",
        "## 内化提醒",
        doc.anti_jargon_note.strip(),
    ]
    if doc.emotional_pattern:
        lines.extend(["", "## 情感模式镜鉴", doc.emotional_pattern.strip()])
    if doc.gentle_bridge:
        lines.extend(["", "## 轻量引入语", doc.gentle_bridge.strip()])
    lines.append("")
    return "\n".join(lines)


def _split_markdown_sections(body: str) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current_heading: str | None = None
    for raw_line in body.splitlines():
        stripped = raw_line.strip()
        if stripped.startswith("## "):
            current_heading = stripped[3:].strip()
            sections[current_heading] = []
        elif current_heading is not None:
            sections[current_heading].append(raw_line.rstrip())
    return sections


def _extract_paragraph(lines: list[str]) -> str:
    cleaned = [line.strip() for line in lines if line.strip()]
    return " ".join(cleaned).strip()


def _extract_bullets(lines: list[str]) -> list[str]:
    items: list[str] = []
    for raw in lines:
        stripped = raw.strip()
        if not stripped:
            continue
        if stripped.startswith("- ") or stripped.startswith("* "):
            items.append(stripped[2:].strip())
        else:
            items.append(stripped)
    return [item for item in items if item]


def parse_knowledge_card_markdown(path: Path) -> KnowledgeCardDocument:
    raw = path.read_text(encoding="utf-8")
    if not raw.startswith("---"):
        raise ValueError(f"{path} is missing YAML frontmatter")
    parts = raw.split("---", 2)
    if len(parts) < 3:
        raise ValueError(f"{path} has malformed YAML frontmatter")
    meta = yaml.safe_load(parts[1])
    if not isinstance(meta, dict):
        raise ValueError(f"{path} frontmatter must be a mapping")

    sections = _split_markdown_sections(parts[2])
    payload = {
        **meta,
        "core_insight": _extract_paragraph(sections.get("核心洞察", [])),
        "ldr_scenarios": _extract_bullets(sections.get("异地高频触发场景", [])),
        "empathy_questions": _extract_bullets(sections.get("温柔探索提问", [])),
        "phrasing_examples": _extract_bullets(sections.get("自然表达参考", [])),
        "anti_jargon_note": _extract_paragraph(sections.get("内化提醒", [])),
        "emotional_pattern": _extract_paragraph(sections.get("情感模式镜鉴", [])) or None,
        "gentle_bridge": _extract_paragraph(sections.get("轻量引入语", [])) or None,
    }
    return KnowledgeCardDocument.model_validate(payload)


def load_knowledge_cards_from_dir(cards_dir: Path) -> list[KnowledgeCardDocument]:
    if not cards_dir.exists():
        return []
    docs: list[KnowledgeCardDocument] = []
    for file_path in sorted(cards_dir.rglob("*.md")):
        docs.append(parse_knowledge_card_markdown(file_path))
    return docs


def extract_query_tags(query_text: str) -> set[str]:
    lowered = query_text.lower()
    matched: set[str] = set()
    for keywords, tags in _KEYWORD_TO_TAGS:
        if any(word in lowered for word in keywords):
            matched.update(tags)
    return matched


def _extract_bigrams(text_value: str) -> set[str]:
    cleaned = re.sub(r"[\s，。！？、；：“”‘’（）()\[\]【】,.!?;:\"'/\n\r]+", " ", text_value)
    tokens: set[str] = set()
    for chunk in cleaned.split():
        if len(chunk) <= 1:
            continue
        if re.fullmatch(r"[a-zA-Z0-9_-]{2,}", chunk):
            tokens.add(chunk.lower())
            continue
        for idx in range(len(chunk) - 1):
            gram = chunk[idx : idx + 2]
            if gram not in _STOP_BIGRAMS:
                tokens.add(gram)
    return tokens


def _cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    if len(vec_a) != len(vec_b) or not vec_a:
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b, strict=True))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def format_card_for_prompt(card: KnowledgeCard) -> str:
    payload = card.card_payload if isinstance(card.card_payload, dict) else {}
    core = str(payload.get("core_insight", "")).strip()
    questions = payload.get("empathy_questions") or []
    examples = payload.get("phrasing_examples") or []
    lines = [f"【{card.title}】{core[:140]}"]
    if isinstance(questions, list) and questions:
        lines.append(f"可参考探索提问：{str(questions[0]).strip()[:90]}")
    if isinstance(examples, list) and examples:
        lines.append(f"自然表达参考：{str(examples[0]).strip()[:90]}")
    if card.category == "film":
        bridge = str(payload.get("gentle_bridge") or "").strip()
        if bridge:
            lines.append(f"轻量镜鉴（仅贴合时可用）：{bridge[:90]}")
    return "\n".join(lines)[:380]


@dataclass(frozen=True)
class RetrievedKnowledgeCard:
    id: str
    category: str
    title: str
    source_work: str
    rrf_score: float
    prompt_text: str


class KnowledgeRetriever:
    """Hybrid pgvector + Tag/Keyword RRF retriever with diversity & film cooldown."""

    def __init__(
        self,
        session_factory: sessionmaker[Session],
        router: AIProviderRouter | None = None,
    ) -> None:
        self.session_factory = session_factory
        self.router = router

    def retrieve(
        self,
        *,
        skill: str,
        query_text: str,
        allow_film: bool = True,
        max_cards: int = 3,
    ) -> list[RetrievedKnowledgeCard]:
        normalized_query = query_text.strip()
        if not normalized_query or max_cards <= 0:
            return []

        try:
            with self.session_factory() as session:
                cards = session.scalars(
                    select(KnowledgeCard).where(KnowledgeCard.reusability_score >= 4)
                ).all()
                eligible = [
                    card
                    for card in cards
                    if isinstance(card.applicable_skills, list) and skill in card.applicable_skills
                ]
                if not eligible:
                    return []

                eligible_by_id = {card.id: card for card in eligible}
                vector_ids = self._vector_top_ids(
                    session,
                    skill=skill,
                    query_text=normalized_query,
                    eligible=eligible,
                    eligible_ids=set(eligible_by_id),
                )
                keyword_ids = self._keyword_top_ids(
                    query_text=normalized_query,
                    eligible=eligible,
                    min_score=self._min_keyword_score(),
                )
                if not vector_ids and not keyword_ids:
                    return []

                rrf_scores: dict[str, float] = {}
                for rank, card_id in enumerate(vector_ids[:10], start=1):
                    rrf_scores[card_id] = rrf_scores.get(card_id, 0.0) + 1.0 / (RRF_K + rank)
                for rank, card_id in enumerate(keyword_ids[:10], start=1):
                    rrf_scores[card_id] = rrf_scores.get(card_id, 0.0) + 1.0 / (RRF_K + rank)

                ranked_ids = sorted(
                    rrf_scores,
                    key=lambda cid: (
                        -rrf_scores[cid],
                        -eligible_by_id[cid].reusability_score,
                        cid,
                    ),
                )

                selected: list[RetrievedKnowledgeCard] = []
                non_film_count = 0
                film_count = 0
                for card_id in ranked_ids:
                    card = eligible_by_id[card_id]
                    if card.category == "film":
                        if not allow_film or film_count >= 1:
                            continue
                        film_count += 1
                    else:
                        if non_film_count >= 2:
                            continue
                        non_film_count += 1

                    selected.append(
                        RetrievedKnowledgeCard(
                            id=card.id,
                            category=card.category,
                            title=card.title,
                            source_work=card.source_work,
                            rrf_score=rrf_scores[card_id],
                            prompt_text=format_card_for_prompt(card),
                        )
                    )
                    if len(selected) >= max_cards:
                        break

                return selected
        except Exception:
            return []

    def _vector_top_ids(
        self,
        session: Session,
        *,
        skill: str,
        query_text: str,
        eligible: list[KnowledgeCard],
        eligible_ids: set[str],
    ) -> list[str]:
        if (
            self.router is None
            or not self.router.settings.rag_use_remote_embedding
            or not self.router.has_embedding_provider
        ):
            return []
        query_vec = self.router.embed_text(query_text, dimensions=EMBEDDING_DIMENSIONS)
        if not query_vec:
            return []

        bind = session.get_bind()
        if bind.dialect.name == "postgresql":
            try:
                rows = session.execute(
                    text(
                        "SELECT id FROM knowledge_cards "
                        "WHERE embedding IS NOT NULL "
                        "AND reusability_score >= 4 "
                        # Cosine distance floor: similarity >= threshold (I27).
                        f"AND (embedding <=> CAST(:qvec AS vector({EMBEDDING_DIMENSIONS}))) "
                        "<= :max_distance "
                        "AND applicable_skills @> CAST(:skill_json AS jsonb) "
                        f"ORDER BY embedding <=> CAST(:qvec AS vector({EMBEDDING_DIMENSIONS})) ASC "
                        "LIMIT 10"
                    ),
                    {
                        "skill_json": json.dumps([skill]),
                        "qvec": format_pgvector(query_vec),
                        "max_distance": 1.0 - self._min_vector_similarity(),
                    },
                ).scalars()
                return [cid for cid in rows if cid in eligible_ids]
            except Exception:
                return []

        scored: list[tuple[float, str]] = []
        for card in eligible:
            if not card.embedding:
                continue
            sim = _cosine_similarity(query_vec, card.embedding)
            if sim >= self._min_vector_similarity():
                scored.append((sim, card.id))
        scored.sort(key=lambda item: (-item[0], item[1]))
        return [cid for _, cid in scored[:10]]

    def _min_keyword_score(self) -> float:
        if self.router is not None:
            return self.router.settings.rag_min_keyword_score
        return 2.0

    def _min_vector_similarity(self) -> float:
        if self.router is not None:
            return self.router.settings.rag_min_vector_similarity
        return 0.30

    @staticmethod
    def _keyword_top_ids(
        *,
        query_text: str,
        eligible: list[KnowledgeCard],
        min_score: float = 2.0,
    ) -> list[str]:
        query_tags = extract_query_tags(query_text)
        query_grams = _extract_bigrams(query_text)
        scored: list[tuple[float, str]] = []

        for card in eligible:
            card_tags = set(card.conflict_tags or [])
            tag_hits = len(query_tags & card_tags)
            title_hits = len(query_grams & _extract_bigrams(card.title))
            body_hits = len(query_grams & _extract_bigrams(card.search_text))
            score = 3.0 * tag_hits + 1.5 * title_hits + 0.5 * body_hits
            # Relevance floor (I27): stray bigram hits must not recall cards.
            if score >= min_score:
                scored.append((score, card.id))

        scored.sort(key=lambda item: (-item[0], item[1]))
        return [cid for _, cid in scored[:10]]
