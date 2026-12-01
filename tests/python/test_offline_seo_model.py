"""Tests for strictly-typed offline SEO model SDK and CLI (`ml/offline_model.py`)."""

from __future__ import annotations

import json
from unittest.mock import MagicMock, patch

from pydantic import ValidationError
import pytest
import requests

from ml.offline_model import (
    DEFAULT_OLLAMA_MODEL,
    EntityGapResult,
    FullSeoBundle,
    MetadataResult,
    OfflineSeoModel,
    PageClassificationResult,
    RagContextChunk,
    RagSynthesisResult,
    SchemaResult,
    SeoPageInput,
    TaskExecutionEnvelope,
    is_local_ollama_url,
    main,
)


def _sample_page(**overrides: object) -> SeoPageInput:
    payload: dict[str, object] = {
        "url": "https://example.com/hotels/dhaka-grand",
        "title": "Dhaka Grand Hotel | Luxury Stay",
        "brand": "Dhaka Grand",
        "city": "Dhaka",
        "vertical": "hospitality",
        "body_text": "Dhaka Grand Hotel offers quiet suites and airport transfers in Gulshan, Dhaka.",
        "headings": ["Rooms and Suites"],
    }
    payload.update(overrides)
    return SeoPageInput.model_validate(payload)


def test_loopback_ollama_url_guard() -> None:
    assert is_local_ollama_url("http://127.0.0.1:11434")
    assert is_local_ollama_url("http://localhost:11434")
    assert is_local_ollama_url("http://host.docker.internal:11434")
    assert not is_local_ollama_url("https://api.example.com")
    assert not is_local_ollama_url("ftp://127.0.0.1:11434")

    with pytest.raises(ValueError, match="non-local"):
        OfflineSeoModel(base_url="https://remote-host.example.com")


def test_strict_pydantic_contracts_reject_invalid_fields() -> None:
    with pytest.raises(ValidationError):
        SeoPageInput.model_validate({"url": "https://example.com", "unexpected": True})

    with pytest.raises(ValidationError):
        MetadataResult(
            title="A" * 61,
            meta_description="Short valid description",
            h1="Valid H1",
            focus_keyword="hotel",
            language="en",
        )

    with pytest.raises(ValidationError):
        SchemaResult(
            primary_type="InventedSchemaType",
            additional_types=[],
            json_ld={"@context": "https://schema.org", "@type": "WebPage"},
            rationale="Invalid primary type",
        )

    with pytest.raises(ValidationError):
        SchemaResult(
            primary_type="Hotel",
            additional_types=[],
            json_ld={"@context": "https://invalid.example.com", "@type": "Hotel"},
            rationale="Missing schema.org context",
        )


def test_deterministic_offline_full_bundle_and_bangla_variants() -> None:
    client = OfflineSeoModel(mode="deterministic")
    page = _sample_page(
        rag_chunks=[
            RagContextChunk(
                id="chunk-1",
                url="https://example.com/hotels/dhaka-grand",
                heading="Overview",
                content="Dhaka Grand Hotel provides suites in Gulshan, Dhaka with airport pickup.",
                score=0.95,
            )
        ],
        question="Where is Dhaka Grand Hotel located?",
    )

    bundle = client.run_full(page)
    assert isinstance(bundle, FullSeoBundle)
    assert bundle.meta.provenance == "deterministic-offline"
    assert bundle.meta.offline_capable is True
    assert len(bundle.metadata.title) <= 60
    assert len(bundle.metadata.meta_description) <= 160
    assert bundle.metadata_bn is not None
    assert bundle.metadata_bn.language == "bn"
    assert bundle.schema_markup.primary_type == "Hotel"
    assert bundle.rag_synthesis is not None
    assert bundle.rag_synthesis.grounded_only is True
    assert bundle.rag_synthesis.citations[0].chunk_id == "chunk-1"

    banglish_page = _sample_page(target_language="bn-Latn")
    bn_latn, meta = client.generate_metadata(banglish_page)
    assert bn_latn.language == "bn-Latn"
    assert meta.provenance == "deterministic-offline"


def test_rag_empty_chunks_refuses_to_hallucinate() -> None:
    client = OfflineSeoModel(mode="deterministic")
    result, meta = client.synthesize_rag(_sample_page(rag_chunks=[], question="Breakfast hours?"))
    assert isinstance(result, RagSynthesisResult)
    assert result.grounded_only is True
    assert result.citations == []
    assert "Insufficient grounded context" in result.answer
    assert meta.provenance == "deterministic-offline"


def test_ollama_structured_decoding_and_auto_fallback() -> None:
    page = _sample_page()
    fake_json = {
        "title": "Dhaka Grand Hotel | Stay in Dhaka",
        "meta_description": "Discover quiet suites and Gulshan location details at Dhaka Grand Hotel in Dhaka.",
        "h1": "Dhaka Grand Hotel",
        "focus_keyword": "dhaka grand hotel",
        "language": "en",
    }
    mock_response = MagicMock()
    mock_response.raise_for_status.return_value = None
    mock_response.json.return_value = {"message": {"content": json.dumps(fake_json)}}

    client = OfflineSeoModel(model_id=DEFAULT_OLLAMA_MODEL, mode="auto")
    with patch("ml.offline_model.requests.post", return_value=mock_response) as post_mock:
        envelope = client.run_task("metadata_generation", page)

    assert isinstance(envelope, TaskExecutionEnvelope)
    assert isinstance(envelope.output, MetadataResult)
    assert envelope.meta.provenance == "own-model-ollama"
    assert envelope.meta.model_id == DEFAULT_OLLAMA_MODEL
    posted_body = post_mock.call_args.kwargs["json"]
    assert posted_body["think"] is False
    assert isinstance(posted_body["format"], dict)

    # Connection error in auto mode falls back cleanly to deterministic-offline
    with patch("ml.offline_model.requests.post", side_effect=requests.ConnectionError("daemon down")):
        fallback_env = client.run_task("page_classification", page)
    assert isinstance(fallback_env, TaskExecutionEnvelope)
    assert isinstance(fallback_env.output, PageClassificationResult)
    assert fallback_env.meta.provenance == "deterministic-offline"
    assert fallback_env.meta.fallback_reason is not None

    # Connection error in strict ollama mode raises RuntimeError
    strict_client = OfflineSeoModel(mode="ollama")
    with patch("ml.offline_model.requests.post", side_effect=requests.ConnectionError("daemon down")):
        with pytest.raises(RuntimeError, match="Ollama inference failed"):
            strict_client.classify_page(page)


def test_cli_run_and_info_json(capsys: pytest.CaptureFixture[str]) -> None:
    code = main(
        [
            "run",
            "--mode",
            "deterministic",
            "--task",
            "entity_gap_analysis",
            "--url",
            "https://example.com/dining",
            "--title",
            "Rooftop Restaurant",
        ]
    )
    assert code == 0
    captured = json.loads(capsys.readouterr().out)
    parsed = TaskExecutionEnvelope.model_validate(captured)
    assert parsed.task == "entity_gap_analysis"
    assert isinstance(parsed.output, EntityGapResult)
