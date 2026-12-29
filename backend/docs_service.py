"""Markdown learning docs loader and metadata parser."""

from __future__ import annotations

import math
from pathlib import Path

from backend.config import DISCLAIMER, DOCS_DIR
from backend.schemas import DocDetailResponse, DocsListResponse, DocSummary


def _parse_frontmatter(raw: str) -> tuple[dict[str, str], str]:
    lines = raw.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}, raw
    meta: dict[str, str] = {}
    end_idx = None
    for i in range(1, len(lines)):
        if lines[i].strip() == "---":
            end_idx = i
            break
        if ":" in lines[i]:
            k, v = lines[i].split(":", 1)
            meta[k.strip().lower()] = v.strip()
    if end_idx is None:
        return {}, raw
    body = "\n".join(lines[end_idx + 1 :]).lstrip("\n")
    return meta, body


CATEGORIES: dict[str, str] = {"learn": "Learn", "market-drivers": "Market drivers"}


def resolve_section(value: str) -> str | None:
    """Resolve a display name or a section id, ignoring case."""
    key = value.strip().lower().replace("_", "-").replace(" ", "-")
    return key if key in CATEGORIES else None


class DocsService:
    """Loads educational Markdown guides from the docs/ directory."""

    def __init__(self, docs_dir: Path | None = None) -> None:
        self.docs_dir = docs_dir or DOCS_DIR

    def _load_one(self, path: Path) -> tuple[DocSummary, str]:
        raw = path.read_text(encoding="utf-8")
        meta, body = _parse_frontmatter(raw)
        slug = path.stem
        title = meta.get("title") or slug.replace("-", " ").title()
        summary = meta.get("summary") or ""
        order = int(meta.get("order", "99"))
        tags = [t.strip() for t in meta.get("tags", "").split(",") if t.strip()]
        raw_category = meta.get("category") or meta.get("section") or "Learn"
        section = resolve_section(raw_category)
        # Custom categories remain readable; the bundled guides use the two standard ones.
        if section is None:
            category = raw_category
            section = raw_category.strip().lower().replace(" ", "-")
        else:
            category = CATEGORIES[section]
        words = len(body.split())
        reading_time = max(1, math.ceil(words / 200))
        return (
            DocSummary(
                slug=slug,
                title=title,
                summary=summary,
                order=order,
                reading_time_min=reading_time,
                tags=tags,
                category=category,
                section=section,
            ),
            body,
        )

    def list_docs(self, category: str | None = None) -> DocsListResponse:
        wanted = None
        if category is not None:
            wanted = resolve_section(category)
            if wanted is None:
                raise ValueError(
                    "Unknown category. Use 'Learn' (learn) or 'Market drivers' (market-drivers)."
                )
        if not self.docs_dir.exists():
            return DocsListResponse(count=0, docs=[], disclaimer=DISCLAIMER)
        summaries: list[DocSummary] = []
        for path in sorted(self.docs_dir.glob("*.md")):
            summary, _ = self._load_one(path)
            summaries.append(summary)
        if wanted is not None:
            summaries = [d for d in summaries if d.section == wanted]
        summaries.sort(key=lambda d: (d.order, d.slug))
        return DocsListResponse(count=len(summaries), docs=summaries, disclaimer=DISCLAIMER)

    def get_doc(self, slug: str) -> DocDetailResponse:
        # Prevent path traversal
        if "/" in slug or "\\" in slug or ".." in slug:
            raise KeyError(f"Invalid doc slug: {slug}")
        path = self.docs_dir / f"{slug}.md"
        if not path.exists():
            raise KeyError(f"Doc '{slug}' not found.")
        summary, body = self._load_one(path)
        return DocDetailResponse(
            **summary.model_dump(),
            content_markdown=body,
            disclaimer=DISCLAIMER,
        )
