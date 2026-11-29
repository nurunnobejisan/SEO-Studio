"""v3 WP8 — per-property training consent at build time.

The builders must re-check the current consent decision immediately before
emitting a row. A stale ``consent: true`` flag on a reviewed row is not enough:
revocation has to remove first-party rows from every future build.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ml.train.build_classifier import gate_classifier_row  # noqa: E402
from ml.train.build_dpo import build_dpo_v2  # noqa: E402
from ml.train.build_sft import build_sft_v2  # noqa: E402
from ml.train.build_tier2 import build_tier2_slices  # noqa: E402
from ml.train.consent import (  # noqa: E402
    ConsentError,
    is_consented,
    load_consents,
    property_id_of,
)


def _consent_file(tmp_path: Path, *records: dict[str, Any]) -> Path:
    path = tmp_path / "training-consent.jsonl"
    path.write_text(
        "\n".join(json.dumps(record, sort_keys=True) for record in records) + "\n",
        encoding="utf-8",
    )
    return path


def _decision(property_id: str, value: bool) -> dict[str, Any]:
    return {
        "propertyId": property_id,
        "trainingConsent": value,
        "updatedAt": "2026-11-29T00:00:00Z",
        "updatedBy": "operator-1",
    }


def _sft_row() -> dict[str, Any]:
    return {
        "task": "schema_generation",
        "source": "vault",
        "provenance": "measured",
        "synthetic": False,
        "consent": True,
        "tenantId": "tenant-1",
        "propertyId": "prop-1",
        "input": {
            "url": "https://consent-fixture.example/",
            "text": "Hotel Aurora offers twelve rooms.",
        },
        "output": {
            "@context": "https://schema.org",
            "@type": "Hotel",
            "name": "Hotel Aurora",
        },
    }


def _dpo_pair() -> dict[str, Any]:
    return {
        "origin": "healing",
        "input": {
            "url": "https://consent-pair-fixture.example/",
            "text": "Hotel Aurora offers twelve rooms.",
        },
        "record": {
            "consent": True,
            "tenantId": "tenant-1",
            "propertyId": "prop-1",
            "task": "metadata_generation",
            "synthetic": False,
        },
        "chosen": {"title": "Hotel Aurora | Official Site"},
        "rejected": {"title": "Hotel Aurora | Book Direct"},
    }


def test_consent_file_defaults_closed_and_last_decision_wins(tmp_path: Path) -> None:
    assert load_consents(tmp_path / "missing.jsonl") == {}

    path = _consent_file(tmp_path, _decision("prop-1", True), _decision("prop-1", False))
    assert load_consents(path) == {"prop-1": False}
    assert is_consented("prop-1", load_consents(path)) is False
    assert is_consented("prop-2", load_consents(path)) is False


def test_malformed_consent_file_fails_closed(tmp_path: Path) -> None:
    path = tmp_path / "training-consent.jsonl"
    path.write_text('{"propertyId": "prop-1", "trainingConsent": "yes"}\n', encoding="utf-8")
    try:
        load_consents(path)
    except ConsentError:
        pass
    else:
        raise AssertionError("malformed consent rows must refuse a build")


def test_property_id_is_read_from_row_or_nested_metadata() -> None:
    assert property_id_of({"propertyId": " prop-1 "}) == "prop-1"
    assert property_id_of({"metadata": {"propertyId": "prop-2"}}) == "prop-2"
    assert property_id_of({}) == ""


def test_sft_builder_refuses_revoked_property(tmp_path: Path) -> None:
    path = _consent_file(tmp_path, _decision("prop-1", False))
    rows, report = build_sft_v2(
        [_sft_row()],
        consent_path=path,
        html_validator=lambda _task, _html: (True, ""),
    )
    assert rows == []
    assert report["refusedByReason"]["property_consent_missing_or_revoked"] >= 1

    granted_path = _consent_file(tmp_path, _decision("prop-1", True))
    granted, _ = build_sft_v2(
        [_sft_row()],
        consent_path=granted_path,
        html_validator=lambda _task, _html: (True, ""),
    )
    assert len(granted) == 1
    assert granted[0]["meta"]["propertyId"] == "prop-1"


def test_dpo_builder_refuses_revoked_property(tmp_path: Path) -> None:
    path = _consent_file(tmp_path, _decision("prop-1", False))
    rows, report = build_dpo_v2([_dpo_pair()], consent_path=path)
    assert rows == []
    assert report["refusedByReason"]["property_consent_missing_or_revoked"] >= 1

    granted_path = _consent_file(tmp_path, _decision("prop-1", True))
    granted, _ = build_dpo_v2([_dpo_pair()], consent_path=granted_path)
    assert len(granted) == 1
    assert granted[0]["metadata"]["propertyId"] == "prop-1"


def test_classifier_and_tier2_gates_fail_closed_without_current_consent() -> None:
    row = {
        "source": "vault",
        "consent": True,
        "tenantId": "tenant-1",
        "propertyId": "prop-1",
        "input": {
            "url": "https://consent-gate-fixture.example/rooms",
            "text": "Hotel Aurora offers twelve rooms.",
        },
        "output": {"pageType": "hotel_homepage"},
    }
    clean, reason = gate_classifier_row(
        row, golden_hosts=frozenset(), consents={"prop-1": False}
    )
    assert clean is None
    assert reason == "property_consent_missing_or_revoked"

    tier2 = {
        "task": "rag_synthesis",
        "source": "vault",
        "consent": True,
        "tenantId": "tenant-1",
        "propertyId": "prop-1",
        "messages": [
            {"role": "system", "content": "You are the RAG synthesis specialist."},
            {"role": "user", "content": "Summarize Hotel Aurora."},
            {"role": "assistant", "content": "It offers twelve rooms."},
        ],
    }
    kept, report = build_tier2_slices([(tier2, None)], consents={"prop-1": False})
    assert kept["rag_synthesis"] == []
    assert report["refusedByReason"]["property_consent_missing_or_revoked"] >= 1
