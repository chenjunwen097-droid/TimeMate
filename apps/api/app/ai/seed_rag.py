from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.ai.providers import AIProviderRouter
from app.ai.rag import (
    EMBEDDING_DIMENSIONS,
    evaluate_card_quality,
    load_knowledge_cards_from_dir,
)
from app.db import build_engine, build_session_factory
from app.models.knowledge_card import KnowledgeCard
from app.settings import get_settings

DEFAULT_CARDS_DIR = Path(__file__).resolve().parents[4] / "knowledge" / "cards"


@dataclass(frozen=True)
class SeedReport:
    total_cards: int
    inserted: int
    updated: int
    embedded: int
    skipped_embeddings: int
    deleted: int = 0


def seed_knowledge_cards(
    session: Session,
    *,
    cards_dir: Path = DEFAULT_CARDS_DIR,
    router: AIProviderRouter | None = None,
    skip_embeddings: bool = False,
    force_embed: bool = False,
    batch_size: int = 16,
    prune_stale: bool = True,
) -> SeedReport:
    docs = load_knowledge_cards_from_dir(cards_dir)
    if not docs:
        raise RuntimeError(f"No knowledge cards found under {cards_dir}")

    for doc in docs:
        violations = evaluate_card_quality(doc)
        if violations:
            raise ValueError(f"Card {doc.id} failed quality gate: {violations}")

    inserted = 0
    updated = 0
    to_embed: list[KnowledgeCard] = []

    for doc in docs:
        content_hash = doc.compute_content_hash()
        search_text = doc.build_search_text()
        payload = doc.to_card_payload()
        existing = session.get(KnowledgeCard, doc.id)

        if existing is None:
            record = KnowledgeCard(
                id=doc.id,
                category=doc.category,
                title=doc.title,
                source_work=doc.source_work,
                region=doc.region,
                work_type=doc.work_type,
                conflict_tags=doc.conflict_tags,
                applicable_skills=doc.applicable_skills,
                reusability_score=doc.reusability_score,
                card_payload=payload,
                search_text=search_text,
                content_hash=content_hash,
                embedding=None,
            )
            session.add(record)
            inserted += 1
            to_embed.append(record)
            continue

        changed = existing.content_hash != content_hash
        existing.category = doc.category
        existing.title = doc.title
        existing.source_work = doc.source_work
        existing.region = doc.region
        existing.work_type = doc.work_type
        existing.conflict_tags = doc.conflict_tags
        existing.applicable_skills = doc.applicable_skills
        existing.reusability_score = doc.reusability_score
        existing.card_payload = payload
        existing.search_text = search_text
        existing.content_hash = content_hash
        if changed:
            updated += 1
        if force_embed or changed or existing.embedding is None:
            to_embed.append(existing)

    embedded = 0
    if not skip_embeddings and router is not None and router.has_embedding_provider and to_embed:
        safe_batch = max(1, batch_size)
        for start in range(0, len(to_embed), safe_batch):
            chunk = to_embed[start : start + safe_batch]
            vectors = router.embed_texts(
                [item.search_text for item in chunk],
                dimensions=EMBEDDING_DIMENSIONS,
            )
            if vectors is None:
                continue
            for item, vector in zip(chunk, vectors, strict=True):
                item.embedding = vector
                embedded += 1

    deleted = 0
    if prune_stale:
        # Cards removed from knowledge/cards must stop being recalled (I27).
        # docs is non-empty here (empty dir raises above), so a bad path
        # cannot wipe the table.
        current_ids = {doc.id for doc in docs}
        stale_ids = [
            card_id
            for card_id in session.scalars(select(KnowledgeCard.id)).all()
            if card_id not in current_ids
        ]
        if stale_ids:
            session.execute(delete(KnowledgeCard).where(KnowledgeCard.id.in_(stale_ids)))
            deleted = len(stale_ids)

    session.commit()
    return SeedReport(
        total_cards=len(docs),
        inserted=inserted,
        updated=updated,
        embedded=embedded,
        skipped_embeddings=len(to_embed) - embedded,
        deleted=deleted,
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed TimeMate RAG knowledge cards into Postgres.")
    parser.add_argument(
        "--cards-dir",
        type=Path,
        default=DEFAULT_CARDS_DIR,
        help="Directory containing knowledge card Markdown files.",
    )
    parser.add_argument(
        "--skip-embeddings",
        action="store_true",
        help="Upsert metadata/text only without calling Zhipu embedding-3.",
    )
    parser.add_argument(
        "--no-prune",
        action="store_true",
        help="Keep cards that no longer exist under --cards-dir.",
    )
    parser.add_argument(
        "--force-embed",
        action="store_true",
        help="Re-compute embeddings even when card content hash is unchanged.",
    )
    args = parser.parse_args(argv)

    settings = get_settings()
    engine = build_engine(settings.database_url)
    session_factory = build_session_factory(engine)
    router = AIProviderRouter(settings)

    try:
        with session_factory() as session:
            report = seed_knowledge_cards(
                session,
                cards_dir=args.cards_dir,
                router=router,
                skip_embeddings=args.skip_embeddings,
                force_embed=args.force_embed,
                prune_stale=not args.no_prune,
            )
    finally:
        engine.dispose()

    print(
        f"Seeded {report.total_cards} cards "
        f"(inserted={report.inserted}, updated={report.updated}, "
        f"embedded={report.embedded}, skipped_embeddings={report.skipped_embeddings})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
