"""Tests for learning-doc metadata, frontmatter, cross-links, and compatibility."""

from __future__ import annotations

import json
import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.config import DOCS_DIR, FIXTURES_DIR
from backend.docs_service import DocsService, _parse_frontmatter
from backend.main import app
from backend.schemas import DocDetailResponse, DocsListResponse, DocSummary

GUIDES = sorted(DOCS_DIR.glob("*.md"))
SECTIONS = {"Learn": "learn", "Market drivers": "market-drivers"}


@pytest.mark.parametrize("path", GUIDES, ids=lambda p: p.stem)
def test_every_guide_has_valid_frontmatter(path: Path) -> None:
    raw = path.read_text(encoding="utf-8")
    assert raw.startswith("---\n")
    meta, body = _parse_frontmatter(raw)
    for key in ("title", "summary", "order", "tags", "category"):
        assert meta.get(key, "").strip(), f"{path.name}: missing {key}"
    assert set(meta) <= {"title", "summary", "order", "tags", "category", "section"}
    assert meta["order"].isdigit() and int(meta["order"]) > 0
    assert meta["category"] in SECTIONS
    tags = [t.strip() for t in meta["tags"].split(",")]
    assert all(tags) and len(tags) == len(set(tags))
    assert body.startswith("# ")


def test_docs_api_returns_categories_and_unique_order() -> None:
    client = TestClient(app)
    data = DocsListResponse.model_validate(client.get("/api/docs").json())
    assert data.count == len(data.docs) == len(GUIDES)
    orders = [d.order for d in data.docs]
    assert orders == sorted(set(orders))
    assert {d.category for d in data.docs} == set(SECTIONS)
    assert data.docs[0].slug == "01-forex-basics"
    assert "Educational only, not financial advice" in data.disclaimer

    by_slug = {d.slug: d for d in data.docs}
    for i in range(1, 8):
        slug = next(s for s in by_slug if s.startswith(f"0{i}-"))
        assert by_slug[slug].category == "Learn"
    assert by_slug["09-economic-calendar"].category == "Learn"
    market = [d for d in data.docs if d.category == "Market drivers"]
    assert len(market) >= 4
    for doc in data.docs:
        assert doc.section == SECTIONS[doc.category]
        detail = client.get(f"/api/docs/{doc.slug}")
        assert detail.status_code == 200
        parsed = DocDetailResponse.model_validate(detail.json())
        assert parsed.model_dump(include=set(type(doc).model_fields)) == doc.model_dump()


@pytest.mark.parametrize(
    ("query", "expected"),
    [
        ("Market drivers", "Market drivers"),
        ("market-drivers", "Market drivers"),
        ("learn", "Learn"),
        ("Learn", "Learn"),
    ],
)
def test_docs_api_filters_by_category(query: str, expected: str) -> None:
    res = TestClient(app).get("/api/docs", params={"category": query})
    assert res.status_code == 200
    data = res.json()
    assert data["count"] == len(data["docs"]) > 0
    assert {d["category"] for d in data["docs"]} == {expected}


def test_docs_api_rejects_unknown_category() -> None:
    res = TestClient(app).get("/api/docs", params={"category": "unknown"})
    assert res.status_code == 422


@pytest.mark.parametrize(
    ("extra", "category", "section"),
    [
        ("", "Learn", "learn"),
        ("category: Market drivers\n", "Market drivers", "market-drivers"),
        ("section: market-drivers\n", "Market drivers", "market-drivers"),
        ("category: market-drivers\n", "Market drivers", "market-drivers"),
    ],
)
def test_docs_metadata_defaults_and_aliases(
    tmp_path: Path, extra: str, category: str, section: str
) -> None:
    (tmp_path / "custom.md").write_text(
        f"---\ntitle: Custom\norder: 3\n{extra}---\n\n# Custom\n", encoding="utf-8"
    )
    doc = DocsService(tmp_path).get_doc("custom")
    assert (doc.title, doc.order, doc.category, doc.section) == ("Custom", 3, category, section)
    legacy = {
        "slug": "old",
        "title": "Old",
        "summary": "",
        "order": 1,
        "reading_time_min": 1,
        "tags": [],
    }
    assert DocSummary.model_validate(legacy).category == "Learn"


def test_index_and_internal_links() -> None:
    service = DocsService()
    slugs = {p.stem for p in GUIDES}
    index = service.get_doc("08-guide-index")
    assert index.category == "Learn"

    def links(slug: str) -> set[str]:
        body = service.get_doc(slug).content_markdown
        return set(re.findall(r"\]\(([a-z0-9-]+)\.md(?:#[^)]*)?\)", body))

    assert links("08-guide-index") == slugs - {"08-guide-index"}
    new = {d.slug for d in service.list_docs().docs if d.category == "Market drivers"}
    new.add("09-economic-calendar")
    existing_links: set[str] = set()
    for path in GUIDES:
        found = links(path.stem)
        assert found <= slugs, f"{path.name}: broken links {found - slugs}"
        if re.match(r"0[1-7]-", path.stem):
            existing_links |= found
    assert new <= existing_links


@pytest.mark.parametrize("path", [p for p in GUIDES if int(p.name[:2]) >= 9], ids=lambda p: p.stem)
def test_new_guides_have_sources_and_disclaimer(path: Path) -> None:
    body = path.read_text(encoding="utf-8")
    assert "Educational only, not financial advice" in body
    _, sep, sources = body.partition("## Sources")
    assert sep
    assert "https://" in sources


def test_docs_fixtures_match_schema() -> None:
    listing = DocsListResponse.model_validate(
        json.loads((FIXTURES_DIR / "docs_list.json").read_text(encoding="utf-8"))
    )
    detail = DocDetailResponse.model_validate(
        json.loads((FIXTURES_DIR / "doc_detail.json").read_text(encoding="utf-8"))
    )
    actual = DocsService().list_docs()
    assert listing == actual
    assert detail.category == "Learn" and detail.section == "learn"
