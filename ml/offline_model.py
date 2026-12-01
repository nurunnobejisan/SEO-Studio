"""Strictly-typed offline SEO & GEO model SDK + CLI for SEO-Studio.

Runs 100% locally with zero paid APIs:
  1. Local Ollama runtime (`seo-studio:9b`, built from `ml/serve/Modelfile.seo-studio`)
     using JSON-Schema constrained decoding (`/api/chat` with `format` + `think=false`).
  2. Deterministic offline engine fallback when Ollama is stopped, unconfigured, or
     `mode="deterministic"` is selected.

Both execution paths return identical, validated Pydantic v2 models enforcing SERP
character budgets, canonical Schema.org `@type` allowlists (`schemas/known-schema-types.json`),
grounded RAG citations, and zero fabricated search metrics.
"""

from __future__ import annotations

import argparse
from collections.abc import Sequence
from ipaddress import ip_address
import json
import os
from pathlib import Path
import re
import sys
import time
from typing import Any, Literal, TypeVar
from urllib.parse import urlparse

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
import requests

REPO_ROOT = Path(__file__).resolve().parent.parent
KNOWN_SCHEMA_TYPES_PATH = REPO_ROOT / "schemas" / "known-schema-types.json"

DEFAULT_OLLAMA_MODEL = "seo-studio:9b"
DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434"
DEFAULT_TIMEOUT_SECONDS = 90.0

SeoLanguage = Literal["en", "bn", "bn-Latn"]
OfflineTaskName = Literal[
    "metadata_generation",
    "metadata_generation_bn",
    "schema_generation",
    "page_classification",
    "entity_gap_analysis",
    "rag_synthesis",
    "full",
]
PageTypeLabel = Literal[
    "hotel_homepage",
    "room_details",
    "amenities",
    "booking",
    "location",
    "article",
    "landing_page",
    "other",
    "dining",
    "spa",
    "offers",
    "meetings_events",
    "faq",
    "gallery",
    "contact",
]
OfflineExecutionMode = Literal["auto", "ollama", "deterministic"]
ModelProvenance = Literal["own-model-ollama", "deterministic-offline"]
GapCategory = Literal["topic", "attribute", "faq", "schema", "local_signal"]
GapPriority = Literal["high", "medium", "low"]

ModelT = TypeVar("ModelT", bound=BaseModel)

_LOCAL_HOSTNAMES = frozenset({"127.0.0.1", "localhost", "::1", "host.docker.internal"})
_WHITESPACE_RE = re.compile(r"\s+")
_WORD_RE = re.compile(r"[A-Za-z0-9\u0980-\u09FF][A-Za-z0-9\u0980-\u09FF'-]*")


def load_known_schema_types(path: Path = KNOWN_SCHEMA_TYPES_PATH) -> tuple[str, ...]:
    """Load the canonical Schema.org `@type` allowlist."""
    with path.open("r", encoding="utf-8") as handle:
        raw = json.load(handle)
    if not isinstance(raw, list) or not all(isinstance(item, str) for item in raw):
        raise ValueError(f"Invalid known schema types file: {path}")
    return tuple(raw)


KNOWN_SCHEMA_TYPES: frozenset[str] = frozenset(load_known_schema_types())


def is_local_ollama_url(url: str) -> bool:
    """Allow only loopback or container-local hosts so inference stays offline."""
    try:
        parsed = urlparse(url.strip())
    except ValueError:
        return False
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        return False
    host = parsed.hostname.lower()
    if host in _LOCAL_HOSTNAMES:
        return True
    try:
        ip = ip_address(host)
    except ValueError:
        return False
    return ip.is_loopback or ip.is_private


def truncate_at_word_boundary(text: str, max_chars: int) -> str:
    """Trim whitespace and shorten text cleanly to `max_chars` without splitting words."""
    normalized = _WHITESPACE_RE.sub(" ", text).strip()
    if len(normalized) <= max_chars:
        return normalized
    clipped = normalized[:max_chars].rstrip()
    last_space = clipped.rfind(" ")
    if last_space >= max(12, max_chars // 2):
        return clipped[:last_space].rstrip(" ,;:-")
    return clipped


def _normalize_url(value: str) -> str:
    candidate = value.strip()
    parsed = urlparse(candidate)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValueError("URL must be an absolute http:// or https:// URL")
    return candidate


def _extract_primary_type(raw_type: Any) -> str | None:
    if isinstance(raw_type, str) and raw_type.strip():
        return raw_type.strip()
    if isinstance(raw_type, list):
        for entry in raw_type:
            if isinstance(entry, str) and entry.strip():
                return entry.strip()
    return None


class StrictBaseModel(BaseModel):
    """Strict Pydantic v2 base rejecting undeclared keys."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class RagContextChunk(StrictBaseModel):
    """Grounded chunk supplied for RAG synthesis."""

    id: str = Field(min_length=1, max_length=128)
    url: str = Field(min_length=1, max_length=2048)
    heading: str | None = Field(default=None, max_length=240)
    content: str = Field(min_length=1, max_length=8000)
    score: float | None = Field(default=None, ge=0.0, le=1.0)

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        return _normalize_url(value)


class SeoPageInput(StrictBaseModel):
    """Validated page context supplied to the offline SEO model."""

    url: str = Field(min_length=1, max_length=2048)
    title: str | None = Field(default=None, max_length=300)
    meta_description: str | None = Field(default=None, max_length=600)
    h1: str | None = Field(default=None, max_length=300)
    headings: list[str] = Field(default_factory=list, max_length=60)
    body_text: str = Field(default="", max_length=40000)
    brand: str | None = Field(default=None, max_length=160)
    city: str | None = Field(default=None, max_length=120)
    vertical: str = Field(default="general", min_length=1, max_length=64)
    target_language: SeoLanguage = "en"
    focus_keyword: str | None = Field(default=None, max_length=120)
    existing_schema_types: list[str] = Field(default_factory=list, max_length=40)
    rag_chunks: list[RagContextChunk] = Field(default_factory=list, max_length=25)
    question: str | None = Field(default=None, max_length=600)

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        return _normalize_url(value)

    @field_validator("headings", "existing_schema_types")
    @classmethod
    def strip_empty_entries(cls, values: list[str]) -> list[str]:
        return [item.strip() for item in values if item and item.strip()]


class MetadataResult(StrictBaseModel):
    """Bounded SEO title, meta description, H1, and focus keyword."""

    title: str = Field(min_length=1, max_length=60)
    meta_description: str = Field(min_length=1, max_length=160)
    h1: str = Field(min_length=1, max_length=160)
    focus_keyword: str = Field(min_length=1, max_length=100)
    language: SeoLanguage


class SchemaResult(StrictBaseModel):
    """Canonical JSON-LD schema recommendation grounded in known Schema.org types."""

    primary_type: str = Field(min_length=1, max_length=64)
    additional_types: list[str] = Field(default_factory=list, max_length=10)
    json_ld: dict[str, Any]
    rationale: str = Field(min_length=1, max_length=600)

    @field_validator("primary_type")
    @classmethod
    def validate_primary_type(cls, value: str) -> str:
        if value not in KNOWN_SCHEMA_TYPES:
            raise ValueError(f"Unsupported Schema.org @type: {value!r}")
        return value

    @field_validator("additional_types")
    @classmethod
    def validate_additional_types(cls, values: list[str]) -> list[str]:
        invalid = [item for item in values if item not in KNOWN_SCHEMA_TYPES]
        if invalid:
            raise ValueError(f"Unsupported Schema.org @type(s): {invalid}")
        return list(dict.fromkeys(values))

    @model_validator(mode="after")
    def validate_json_ld_envelope(self) -> SchemaResult:
        context = self.json_ld.get("@context")
        if not isinstance(context, str) or "schema.org" not in context:
            raise ValueError("json_ld['@context'] must reference https://schema.org")
        embedded_type = _extract_primary_type(self.json_ld.get("@type"))
        if not embedded_type or embedded_type not in KNOWN_SCHEMA_TYPES:
            raise ValueError(f"json_ld['@type'] must be in KNOWN_SCHEMA_TYPES, got {embedded_type!r}")
        return self


class PageClassificationResult(StrictBaseModel):
    """Typed page classification paired with recommended Schema.org types."""

    page_type: PageTypeLabel
    confidence: float = Field(ge=0.0, le=1.0)
    recommended_schema_types: list[str] = Field(min_length=1, max_length=8)
    signals: list[str] = Field(min_length=1, max_length=12)

    @field_validator("recommended_schema_types")
    @classmethod
    def validate_recommended_types(cls, values: list[str]) -> list[str]:
        invalid = [item for item in values if item not in KNOWN_SCHEMA_TYPES]
        if invalid:
            raise ValueError(f"Unsupported recommended Schema.org type(s): {invalid}")
        return list(dict.fromkeys(values))


class EntityGapItem(StrictBaseModel):
    """Single actionable content/schema entity gap without fabricated metrics."""

    entity: str = Field(min_length=1, max_length=120)
    category: GapCategory
    priority: GapPriority
    evidence_gap: str = Field(min_length=1, max_length=320)


class EntityGapResult(StrictBaseModel):
    """Covered vs missing semantic entities and concrete heading recommendations."""

    covered_entities: list[str] = Field(default_factory=list, max_length=30)
    missing_gaps: list[EntityGapItem] = Field(default_factory=list, max_length=20)
    recommended_headings: list[str] = Field(default_factory=list, max_length=15)


class RagCitation(StrictBaseModel):
    """Exact citation linking synthesis output back to supplied chunks."""

    chunk_id: str = Field(min_length=1, max_length=128)
    url: str = Field(min_length=1, max_length=2048)
    quote_excerpt: str = Field(min_length=1, max_length=300)

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        return _normalize_url(value)


class RagSynthesisResult(StrictBaseModel):
    """Grounded answer synthesized solely from supplied `rag_chunks`."""

    answer: str = Field(min_length=1, max_length=3000)
    citations: list[RagCitation] = Field(default_factory=list, max_length=15)
    grounded_only: bool = True
    missing_information: list[str] = Field(default_factory=list, max_length=10)


class ExecutionMetadata(StrictBaseModel):
    """Execution provenance metadata for every model invocation."""

    model_id: str = Field(min_length=1, max_length=120)
    provenance: ModelProvenance
    offline_capable: bool = True
    latency_ms: int = Field(ge=0)
    fallback_reason: str | None = Field(default=None, max_length=300)


class TaskExecutionEnvelope(StrictBaseModel):
    """Typed wrapper for single-task offline inference."""

    task: ExcludeFullTaskName = Field(description="Executed SEO task identifier")  # type: ignore[name-defined]
    output: (
        MetadataResult
        | SchemaResult
        | PageClassificationResult
        | EntityGapResult
        | RagSynthesisResult
    )
    meta: ExecutionMetadata


ExcludeFullTaskName = Literal[
    "metadata_generation",
    "metadata_generation_bn",
    "schema_generation",
    "page_classification",
    "entity_gap_analysis",
    "rag_synthesis",
]
TaskExecutionEnvelope.model_rebuild()


class FullSeoBundle(StrictBaseModel):
    """Complete strictly-typed end-to-end SEO/GEO output bundle for a page."""

    input_url: str = Field(min_length=1, max_length=2048)
    target_language: SeoLanguage
    classification: PageClassificationResult
    metadata: MetadataResult
    metadata_bn: MetadataResult | None = None
    schema_markup: SchemaResult
    entity_gaps: EntityGapResult
    rag_synthesis: RagSynthesisResult | None = None
    meta: ExecutionMetadata


def _derive_brand(page: SeoPageInput) -> str:
    if page.brand:
        return page.brand
    host = urlparse(page.url).hostname or "Site"
    cleaned = host.removeprefix("www.")
    label = cleaned.split(".")[0] or "Site"
    return label.replace("-", " ").replace("_", " ").title()


def _derive_topic(page: SeoPageInput) -> str:
    for candidate in (page.h1, page.title, *page.headings):
        if candidate and candidate.strip():
            return _WHITESPACE_RE.sub(" ", candidate).strip()
    path = urlparse(page.url).path.strip("/")
    if path:
        return path.split("/")[-1].replace("-", " ").replace("_", " ").title()
    return _derive_brand(page)


def _derive_focus_keyword(page: SeoPageInput, language: SeoLanguage) -> str:
    if page.focus_keyword:
        return truncate_at_word_boundary(page.focus_keyword, 100)
    topic = _derive_topic(page)
    if language == "bn" and page.city:
        return truncate_at_word_boundary(f"{page.city} {topic}", 100)
    tokens = _WORD_RE.findall(topic.lower())
    if not tokens:
        return _derive_brand(page).lower()
    return " ".join(tokens[:4])


def deterministic_classify(page: SeoPageInput) -> PageClassificationResult:
    """Deterministically classify page type and recommend Schema.org types offline."""
    primary_identity = " ".join(
        part for part in [urlparse(page.url).path, page.title or "", page.h1 or ""] if part
    ).lower()
    haystack = " ".join(
        part
        for part in [
            primary_identity,
            " ".join(page.headings[:10]),
            page.body_text[:1500],
            page.vertical,
        ]
        if part
    ).lower()

    signals: list[str] = []
    page_type: PageTypeLabel = "landing_page"
    recommended = ["WebPage", "Organization"]

    if any(term in primary_identity for term in ("faq", "frequently asked", "জিজ্ঞাসা", "প্রশ্ন")):
        page_type = "faq"
        recommended = ["FAQPage", "Question", "Answer", "WebPage"]
        signals.append("faq-markers")
    elif any(term in primary_identity for term in ("contact", "যোগাযোগ", "reach us")):
        page_type = "contact"
        recommended = ["ContactPage", "Organization", "PostalAddress"]
        signals.append("contact-markers")
    elif any(term in primary_identity for term in ("dining", "menu", "restaurant", "cafe", "খাবার", "রেস্তোরাঁ")):
        page_type = "dining"
        recommended = ["Restaurant", "Menu", "WebPage"]
        signals.append("dining-markers")
    elif any(term in primary_identity for term in ("room", "suite", "king bed", "deluxe", "রুম")):
        page_type = "room_details"
        recommended = ["Room", "Hotel", "WebPage"]
        signals.append("room-markers")
    elif any(term in primary_identity for term in ("book", "reserve", "checkout", "বুকিং")):
        page_type = "booking"
        recommended = ["WebPage", "Offer", "Hotel"]
        signals.append("booking-markers")
    elif any(term in haystack for term in ("hotel", "resort", "hostel", "হোটেল", "রিসোর্ট")):
        page_type = "hotel_homepage"
        recommended = ["Hotel", "LodgingBusiness", "PostalAddress", "WebSite"]
        signals.append("hospitality-markers")
    elif any(term in haystack for term in ("spa", "wellness", "massage")):
        page_type = "spa"
        recommended = ["LocalBusiness", "Offer", "WebPage"]
        signals.append("spa-markers")
    elif any(term in haystack for term in ("location", "map", "directions", "অবস্থান")):
        page_type = "location"
        recommended = ["Place", "PostalAddress", "GeoCoordinates"]
        signals.append("location-markers")
    elif any(term in haystack for term in ("offer", "package", "discount", "অফার")):
        page_type = "offers"
        recommended = ["Offer", "OfferCatalog", "WebPage"]
        signals.append("offer-markers")
    elif any(term in haystack for term in ("dining", "menu", "restaurant", "cafe", "খাবার", "রেস্তোরাঁ")):
        page_type = "dining"
        recommended = ["Restaurant", "Menu", "WebPage"]
        signals.append("dining-markers")
    elif any(term in haystack for term in ("faq", "frequently asked", "জিজ্ঞাসা", "প্রশ্ন")):
        page_type = "faq"
        recommended = ["FAQPage", "Question", "Answer", "WebPage"]
        signals.append("faq-markers")
    elif any(term in haystack for term in ("blog", "guide", "article", "news", "নিবন্ধ", "গাইড")):
        page_type = "article"
        recommended = ["Article", "BlogPosting", "BreadcrumbList"]
        signals.append("editorial-markers")
    else:
        signals.append(f"vertical:{page.vertical}")

    valid_recommended = [item for item in recommended if item in KNOWN_SCHEMA_TYPES]
    return PageClassificationResult(
        page_type=page_type,
        confidence=0.82 if signals and not signals[0].startswith("vertical:") else 0.65,
        recommended_schema_types=valid_recommended or ["WebPage"],
        signals=signals,
    )


def deterministic_metadata(page: SeoPageInput, language: SeoLanguage | None = None) -> MetadataResult:
    """Deterministically build bounded metadata in English, Bangla, or Banglish."""
    target_lang = language or page.target_language
    brand = _derive_brand(page)
    topic = _derive_topic(page)
    city = page.city
    keyword = _derive_focus_keyword(page, target_lang)

    if target_lang == "bn":
        base_title = f"{topic} | {brand}" if brand.lower() not in topic.lower() else topic
        if city and city not in base_title and len(base_title) + len(city) + 3 <= 60:
            base_title = f"{base_title} - {city}"
        title = truncate_at_word_boundary(base_title, 60)
        summary_source = page.meta_description or page.body_text
        if summary_source and re.search(r"[\u0980-\u09FF]", summary_source):
            meta_desc = truncate_at_word_boundary(summary_source, 160)
        else:
            place_bit = f" ({city})" if city else ""
            meta_desc = truncate_at_word_boundary(
                f"{brand}{place_bit} সম্পর্কে {topic}-এর যাচাইকৃত তথ্য, মূল বৈশিষ্ট্য ও প্রাসঙ্গিক নির্দেশিকা জানুন।",
                160,
            )
        h1 = truncate_at_word_boundary(page.h1 or topic, 160)
    elif target_lang == "bn-Latn":
        place_bit = f" {city}" if city else ""
        base_title = f"{brand}{place_bit} | {topic}"
        title = truncate_at_word_boundary(base_title, 60)
        meta_desc = truncate_at_word_boundary(
            f"{brand}{place_bit}-er {topic} niye dorkari tottho, service details ar contact guide ekhane dekhun.",
            160,
        )
        h1 = truncate_at_word_boundary(page.h1 or f"{brand} - {topic}", 160)
    else:
        raw_title = (
            f"{topic} | {brand}"
            if brand.lower() not in topic.lower()
            else topic
        )
        if city and city.lower() not in raw_title.lower() and len(raw_title) + len(city) + 3 <= 60:
            raw_title = f"{topic} in {city} | {brand}"
        title = truncate_at_word_boundary(raw_title, 60)
        desc_source = page.meta_description or page.body_text
        if desc_source:
            meta_desc = truncate_at_word_boundary(desc_source, 160)
        else:
            place_phrase = f" in {city}" if city else ""
            meta_desc = truncate_at_word_boundary(
                f"Explore {topic}{place_phrase} with verified details, structure, and overview from {brand}.",
                160,
            )
        h1 = truncate_at_word_boundary(page.h1 or topic, 160)

    return MetadataResult(
        title=title or truncate_at_word_boundary(brand, 60),
        meta_description=meta_desc or truncate_at_word_boundary(title, 160),
        h1=h1 or title,
        focus_keyword=keyword,
        language=target_lang,
    )


def deterministic_schema(page: SeoPageInput, classification: PageClassificationResult | None = None) -> SchemaResult:
    """Deterministically generate grounded JSON-LD without fabricating ratings or prices."""
    classified = classification or deterministic_classify(page)
    primary_type = classified.recommended_schema_types[0]
    additional_types = [
        item for item in classified.recommended_schema_types[1:4] if item != primary_type
    ]
    brand = _derive_brand(page)
    topic = _derive_topic(page)
    description = truncate_at_word_boundary(page.meta_description or page.body_text or topic, 200)

    json_ld: dict[str, Any] = {
        "@context": "https://schema.org",
        "@type": primary_type,
        "name": topic if primary_type in {"Article", "BlogPosting", "FAQPage"} else brand,
        "url": page.url,
        "description": description,
    }
    if page.city and primary_type in {"Hotel", "LodgingBusiness", "LocalBusiness", "Restaurant", "Place"}:
        json_ld["address"] = {
            "@type": "PostalAddress",
            "addressLocality": page.city,
        }

    return SchemaResult(
        primary_type=primary_type,
        additional_types=additional_types,
        json_ld=json_ld,
        rationale=(
            f"Selected {primary_type} from page classification ({classified.page_type}) "
            "using only grounded identity, URL, and location attributes."
        ),
    )


def deterministic_entity_gaps(
    page: SeoPageInput,
    classification: PageClassificationResult | None = None,
) -> EntityGapResult:
    """Deterministically identify covered concepts and missing SEO/GEO structural gaps."""
    classified = classification or deterministic_classify(page)
    covered: list[str] = []
    if page.title:
        covered.append("title-tag")
    if page.meta_description:
        covered.append("meta-description")
    if page.h1:
        covered.append("primary-h1")
    for heading in page.headings[:8]:
        covered.append(heading)
    for schema_type in page.existing_schema_types:
        covered.append(f"schema:{schema_type}")

    gaps: list[EntityGapItem] = []
    headings: list[str] = []
    primary_schema = classified.recommended_schema_types[0]

    if primary_schema not in page.existing_schema_types:
        gaps.append(
            EntityGapItem(
                entity=f"{primary_schema} JSON-LD",
                category="schema",
                priority="high",
                evidence_gap=f"Page does not declare structured data matching classified type {primary_schema}.",
            )
        )
    if not page.h1:
        gaps.append(
            EntityGapItem(
                entity="Primary H1 heading",
                category="attribute",
                priority="high",
                evidence_gap="Input lacks an explicit H1 heading anchoring the main search intent.",
            )
        )
        headings.append(_derive_topic(page))
    if not page.meta_description:
        gaps.append(
            EntityGapItem(
                entity="Unique meta description",
                category="attribute",
                priority="medium",
                evidence_gap="Input lacks an explicit meta description within the 160-character SERP budget.",
            )
        )
    if len(page.headings) < 2:
        gaps.append(
            EntityGapItem(
                entity="Structured section subheadings",
                category="topic",
                priority="medium",
                evidence_gap="Fewer than two section headings supplied; clear H2 sections improve passage retrieval.",
            )
        )
        headings.extend(["Overview and Key Details", "Frequently Asked Questions"])
    if page.city and page.city.lower() not in (page.body_text + " " + (page.title or "")).lower():
        gaps.append(
            EntityGapItem(
                entity=f"City context ({page.city})",
                category="local_signal",
                priority="medium",
                evidence_gap=f"City '{page.city}' is configured in metadata context but absent from visible copy.",
            )
        )

    if classified.page_type != "faq" and "faq" not in " ".join(page.headings).lower():
        gaps.append(
            EntityGapItem(
                entity="Grounded FAQ block",
                category="faq",
                priority="low",
                evidence_gap="Adding factual Q&A pairs helps generative engines cite concise answers directly.",
            )
        )

    return EntityGapResult(
        covered_entities=list(dict.fromkeys(covered))[:30],
        missing_gaps=gaps[:20],
        recommended_headings=list(dict.fromkeys(headings))[:15],
    )


def deterministic_rag_synthesis(page: SeoPageInput) -> RagSynthesisResult:
    """Deterministically synthesize a grounded answer from supplied chunks only."""
    if not page.rag_chunks:
        return RagSynthesisResult(
            answer="Insufficient grounded context: no source chunks were supplied for synthesis.",
            citations=[],
            grounded_only=True,
            missing_information=["At least one retrieved chunk with source URL is required."],
        )

    query_tokens = set(_WORD_RE.findall((page.question or page.title or "").lower()))
    scored: list[tuple[int, int, RagContextChunk]] = []
    for index, chunk in enumerate(page.rag_chunks):
        chunk_tokens = set(_WORD_RE.findall(chunk.content.lower()))
        overlap = len(query_tokens & chunk_tokens) if query_tokens else 1
        scored.append((overlap, -index, chunk))
    scored.sort(reverse=True)

    top_chunks = [item[2] for item in scored[:3]]
    citations = [
        RagCitation(
            chunk_id=chunk.id,
            url=chunk.url,
            quote_excerpt=truncate_at_word_boundary(chunk.content, 240),
        )
        for chunk in top_chunks
    ]
    summary_parts = [truncate_at_word_boundary(chunk.content, 220) for chunk in top_chunks]
    answer = truncate_at_word_boundary(" ".join(summary_parts), 900)

    return RagSynthesisResult(
        answer=answer,
        citations=citations,
        grounded_only=True,
        missing_information=[],
    )


class OfflineSeoModel:
    """Strictly-typed offline SEO & GEO inference client (Ollama -> Deterministic)."""

    def __init__(
        self,
        model_id: str | None = None,
        base_url: str | None = None,
        mode: OfflineExecutionMode = "auto",
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
    ) -> None:
        self.model_id = (model_id or os.getenv("SEO_OFFLINE_MODEL_ID") or DEFAULT_OLLAMA_MODEL).strip()
        resolved_url = (base_url or os.getenv("OLLAMA_HOST") or DEFAULT_OLLAMA_URL).strip().rstrip("/")
        if not resolved_url.startswith(("http://", "https://")):
            resolved_url = f"http://{resolved_url}"
        if not is_local_ollama_url(resolved_url):
            raise ValueError(
                f"OfflineSeoModel refuses non-local Ollama endpoint {resolved_url!r}; "
                "use loopback/local host only."
            )
        self.base_url = resolved_url
        self.mode = mode
        self.timeout_seconds = timeout_seconds

    def health_check(self) -> dict[str, Any]:
        """Inspect local Ollama daemon availability and whether `model_id` is pulled."""
        try:
            response = requests.get(f"{self.base_url}/api/tags", timeout=min(5.0, self.timeout_seconds))
            response.raise_for_status()
            payload = response.json()
            models = [
                str(entry.get("name"))
                for entry in payload.get("models", [])
                if isinstance(entry, dict) and entry.get("name")
            ]
            has_model = self.model_id in models or f"{self.model_id}:latest" in models
            return {
                "ollama_reachable": True,
                "base_url": self.base_url,
                "model_id": self.model_id,
                "model_available": has_model,
                "installed_models": models,
                "deterministic_ready": True,
            }
        except (requests.RequestException, ValueError) as exc:
            return {
                "ollama_reachable": False,
                "base_url": self.base_url,
                "model_id": self.model_id,
                "model_available": False,
                "installed_models": [],
                "deterministic_ready": True,
                "error": str(exc),
            }

    def _call_ollama_structured(
        self,
        task: str,
        page: SeoPageInput,
        schema_cls: type[ModelT],
    ) -> ModelT:
        prompt_payload = {
            "task": task,
            "known_schema_types": sorted(KNOWN_SCHEMA_TYPES),
            "constraints": {
                "title_max_chars": 60,
                "meta_description_max_chars": 160,
                "target_language": page.target_language,
                "no_fabricated_metrics": True,
            },
            "page": page.model_dump(mode="json", exclude_none=True),
        }
        request_body = {
            "model": self.model_id,
            "stream": False,
            "think": False,
            "format": schema_cls.model_json_schema(),
            "options": {"temperature": 0.1, "top_p": 0.9},
            "messages": [
                {
                    "role": "system",
                    "content": (
                        "Return ONLY JSON matching the requested schema. "
                        "Use only facts present in `page` and allowed Schema.org types."
                    ),
                },
                {
                    "role": "user",
                    "content": json.dumps(prompt_payload, ensure_ascii=False),
                },
            ],
        }
        response = requests.post(
            f"{self.base_url}/api/chat",
            json=request_body,
            timeout=self.timeout_seconds,
        )
        response.raise_for_status()
        raw_payload = response.json()
        content = raw_payload.get("message", {}).get("content", "")
        if not isinstance(content, str) or not content.strip():
            raise ValueError("Ollama returned empty message.content")
        return schema_cls.model_validate_json(content)

    def _run_with_fallback(
        self,
        task: str,
        page: SeoPageInput,
        schema_cls: type[ModelT],
        deterministic_fn: Any,
    ) -> tuple[ModelT, ExecutionMetadata]:
        started = time.perf_counter()
        if self.mode == "deterministic":
            output = deterministic_fn()
            return output, ExecutionMetadata(
                model_id="deterministic-offline",
                provenance="deterministic-offline",
                offline_capable=True,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )

        try:
            output = self._call_ollama_structured(task, page, schema_cls)
            return output, ExecutionMetadata(
                model_id=self.model_id,
                provenance="own-model-ollama",
                offline_capable=True,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )
        except Exception as exc:
            if self.mode == "ollama":
                raise RuntimeError(
                    f"Ollama inference failed for task={task!r} with model={self.model_id!r}: {exc}"
                ) from exc
            output = deterministic_fn()
            return output, ExecutionMetadata(
                model_id="deterministic-offline",
                provenance="deterministic-offline",
                offline_capable=True,
                latency_ms=int((time.perf_counter() - started) * 1000),
                fallback_reason=truncate_at_word_boundary(str(exc), 280),
            )

    def generate_metadata(
        self,
        page: SeoPageInput,
        *,
        language: SeoLanguage | None = None,
    ) -> tuple[MetadataResult, ExecutionMetadata]:
        effective_lang = language or page.target_language
        scoped = page.model_copy(update={"target_language": effective_lang})
        task_name = "metadata_generation_bn" if effective_lang in {"bn", "bn-Latn"} else "metadata_generation"
        return self._run_with_fallback(
            task_name,
            scoped,
            MetadataResult,
            lambda: deterministic_metadata(scoped, language=effective_lang),
        )

    def classify_page(self, page: SeoPageInput) -> tuple[PageClassificationResult, ExecutionMetadata]:
        return self._run_with_fallback(
            "page_classification",
            page,
            PageClassificationResult,
            lambda: deterministic_classify(page),
        )

    def generate_schema(self, page: SeoPageInput) -> tuple[SchemaResult, ExecutionMetadata]:
        return self._run_with_fallback(
            "schema_generation",
            page,
            SchemaResult,
            lambda: deterministic_schema(page),
        )

    def analyze_entity_gaps(self, page: SeoPageInput) -> tuple[EntityGapResult, ExecutionMetadata]:
        return self._run_with_fallback(
            "entity_gap_analysis",
            page,
            EntityGapResult,
            lambda: deterministic_entity_gaps(page),
        )

    def synthesize_rag(self, page: SeoPageInput) -> tuple[RagSynthesisResult, ExecutionMetadata]:
        if not page.rag_chunks:
            started = time.perf_counter()
            return deterministic_rag_synthesis(page), ExecutionMetadata(
                model_id="deterministic-offline",
                provenance="deterministic-offline",
                offline_capable=True,
                latency_ms=int((time.perf_counter() - started) * 1000),
            )
        return self._run_with_fallback(
            "rag_synthesis",
            page,
            RagSynthesisResult,
            lambda: deterministic_rag_synthesis(page),
        )

    def run_task(self, task: OfflineTaskName, page: SeoPageInput) -> TaskExecutionEnvelope | FullSeoBundle:
        """Execute a single typed SEO task or the complete `full` SEO bundle."""
        if task == "full":
            return self.run_full(page)
        if task == "metadata_generation":
            output, meta = self.generate_metadata(page, language=page.target_language)
        elif task == "metadata_generation_bn":
            bn_lang: SeoLanguage = "bn-Latn" if page.target_language == "bn-Latn" else "bn"
            output, meta = self.generate_metadata(page, language=bn_lang)
        elif task == "schema_generation":
            output, meta = self.generate_schema(page)
        elif task == "page_classification":
            output, meta = self.classify_page(page)
        elif task == "entity_gap_analysis":
            output, meta = self.analyze_entity_gaps(page)
        elif task == "rag_synthesis":
            output, meta = self.synthesize_rag(page)
        else:
            raise ValueError(f"Unsupported task: {task}")
        return TaskExecutionEnvelope(task=task, output=output, meta=meta)

    def run_full(self, page: SeoPageInput, include_bangla_variant: bool = True) -> FullSeoBundle:
        """Execute classification, metadata (+ optional Bangla), schema, gaps, and RAG synthesis."""
        started = time.perf_counter()
        classification, cls_meta = self.classify_page(page)
        metadata, md_meta = self.generate_metadata(page, language=page.target_language)
        metadata_bn: MetadataResult | None = None
        if include_bangla_variant and page.target_language == "en":
            metadata_bn, _ = self.generate_metadata(page, language="bn")
        schema_markup, schema_meta = self.generate_schema(page)
        entity_gaps, gaps_meta = self.analyze_entity_gaps(page)
        rag_synthesis: RagSynthesisResult | None = None
        if page.rag_chunks:
            rag_synthesis, _ = self.synthesize_rag(page)

        metas = (cls_meta, md_meta, schema_meta, gaps_meta)
        provenance: ModelProvenance = (
            "own-model-ollama"
            if any(item.provenance == "own-model-ollama" for item in metas)
            else "deterministic-offline"
        )
        fallback_reason = next((item.fallback_reason for item in metas if item.fallback_reason), None)
        return FullSeoBundle(
            input_url=page.url,
            target_language=page.target_language,
            classification=classification,
            metadata=metadata,
            metadata_bn=metadata_bn,
            schema_markup=schema_markup,
            entity_gaps=entity_gaps,
            rag_synthesis=rag_synthesis,
            meta=ExecutionMetadata(
                model_id=self.model_id if provenance == "own-model-ollama" else "deterministic-offline",
                provenance=provenance,
                offline_capable=True,
                latency_ms=int((time.perf_counter() - started) * 1000),
                fallback_reason=fallback_reason,
            ),
        )


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="SEO-Studio offline strictly-typed SEO/GEO model CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    info_cmd = subparsers.add_parser("info", help="Check local Ollama connectivity and model status")
    info_cmd.add_argument("--model", default=DEFAULT_OLLAMA_MODEL)
    info_cmd.add_argument("--base-url", default=DEFAULT_OLLAMA_URL)

    run_cmd = subparsers.add_parser("run", help="Run a typed offline SEO task")
    run_cmd.add_argument(
        "--task",
        default="full",
        choices=(
            "metadata_generation",
            "metadata_generation_bn",
            "schema_generation",
            "page_classification",
            "entity_gap_analysis",
            "rag_synthesis",
            "full",
        ),
    )
    run_cmd.add_argument("--mode", default="auto", choices=("auto", "ollama", "deterministic"))
    run_cmd.add_argument("--model", default=DEFAULT_OLLAMA_MODEL)
    run_cmd.add_argument("--base-url", default=DEFAULT_OLLAMA_URL)
    run_cmd.add_argument("--input-file", help="Path to JSON file matching SeoPageInput schema")
    run_cmd.add_argument("--url", help="Page URL if --input-file is not given")
    run_cmd.add_argument("--title", default=None)
    run_cmd.add_argument("--description", default=None)
    run_cmd.add_argument("--h1", default=None)
    run_cmd.add_argument("--body", default="")
    run_cmd.add_argument("--brand", default=None)
    run_cmd.add_argument("--city", default=None)
    run_cmd.add_argument("--vertical", default="general")
    run_cmd.add_argument("--language", default="en", choices=("en", "bn", "bn-Latn"))
    run_cmd.add_argument("--keyword", default=None)
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    client = OfflineSeoModel(
        model_id=args.model,
        base_url=args.base_url,
        mode=getattr(args, "mode", "auto"),
    )

    if args.command == "info":
        payload = {
            **client.health_check(),
            "known_schema_types_count": len(KNOWN_SCHEMA_TYPES),
            "tasks": [
                "metadata_generation",
                "metadata_generation_bn",
                "schema_generation",
                "page_classification",
                "entity_gap_analysis",
                "rag_synthesis",
                "full",
            ],
        }
        print(json.dumps(payload, indent=2, ensure_ascii=False))
        return 0

    if args.input_file:
        raw_input = json.loads(Path(args.input_file).read_text(encoding="utf-8"))
        page = SeoPageInput.model_validate(raw_input)
    elif args.url:
        page = SeoPageInput(
            url=args.url,
            title=args.title,
            meta_description=args.description,
            h1=args.h1,
            body_text=args.body,
            brand=args.brand,
            city=args.city,
            vertical=args.vertical,
            target_language=args.language,
            focus_keyword=args.keyword,
        )
    else:
        parser.error("Provide either --input-file or --url")
        return 2

    result = client.run_task(args.task, page)
    print(result.model_dump_json(indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
