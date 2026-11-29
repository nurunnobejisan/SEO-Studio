"""Tests for the Tier 2 slice builder (ml/train/build_tier2.py, v2 WP4).

Covers:
- a reviewed Tier 2 row is kept with correct meta (task, source, licence, split);
- rows without a Tier 2 task tag are refused (no semantic fabrication);
- non-Tier 2 tasks are refused;
- synthetic unreviewed / repo-synthetic unreviewed rows are refused (D-026);
- unknown sources are refused;
- first-party rows need consent + tenantId;
- duplicate content and golden-set content/hosts are refused;
- PII is stripped;
- the zero-input run is truthful (kept == 0, no exception);
- main() writes per-task slices + report.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

from ml.train.build_tier2 import (  # noqa: E402
    TIER2_JOBS,
    build_tier2_slices,
    main,
)
from ml.train.dataset import golden_fingerprints  # noqa: E402

GOLDEN = REPO_ROOT / "ml" / "eval" / "golden" / "cases.jsonl"


def _write_jsonl(path: Path, rows: list[dict]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "\n".join(json.dumps(r, sort_keys=True) for r in rows) + ("\n" if rows else ""),
        encoding="utf-8",
    )


def _tier2_row(overrides: dict | None = None) -> dict:
    row = {
        "task": "rag_synthesis",
        "source": "repo-synthetic",
        "reviewed": True,
        "reviewedBy": "human-1",
        "url": "https://docs.example.com/guide",
        "messages": [
            {"role": "system", "content": "You are the RAG synthesis specialist."},
            {"role": "user", "content": "Summarize the retrieved passages for Hotel Aurora."},
            {"role": "assistant", "content": "The passages describe 12 rooms and a sauna."},
        ],
    }
    row.update(overrides or {})
    return row


def test_reviewed_tier2_row_is_kept() -> None:
    kept, report = build_tier2_slices([(_tier2_row(), None)])
    assert len(kept["rag_synthesis"]) == 1
    out = kept["rag_synthesis"][0]
    assert out["meta"]["task"] == "rag_synthesis"
    assert out["meta"]["category"] == "rag_synthesis"
    assert out["meta"]["source"] == "repo-synthetic"
    assert out["meta"]["humanReviewed"] is True
    assert out["meta"]["synthetic"] is False
    assert out["meta"]["split"] in {"train", "eval"}
    assert report["kept"] == 1
    assert report["refusedByReason"] == {}


def test_missing_task_tag_is_refused() -> None:
    row = _tier2_row()
    del row["task"]
    kept, report = build_tier2_slices([(row, "repo-synthetic")])
    assert all(not rows for rows in kept.values())
    assert report["refusedByReason"] == {"missing_task": 1}


def test_non_tier2_task_is_refused() -> None:
    kept, report = build_tier2_slices([(_tier2_row({"task": "metadata_generation"}), None)])
    assert all(not rows for rows in kept.values())
    assert report["refusedByReason"] == {"not_a_tier2_task": 1}


def test_synthetic_unreviewed_is_refused() -> None:
    row = _tier2_row({"synthetic": True})
    del row["reviewed"]
    del row["reviewedBy"]
    kept, report = build_tier2_slices([(row, None)])
    assert all(not rows for rows in kept.values())
    assert report["refusedByReason"] == {"synthetic_unreviewed": 1}


def test_repo_synthetic_unreviewed_is_refused() -> None:
    row = _tier2_row()
    del row["reviewed"]
    del row["reviewedBy"]
    kept, report = build_tier2_slices([(row, None)])
    assert all(not rows for rows in kept.values())
    assert report["refusedByReason"] == {"repo_synthetic_unreviewed": 1}


def test_unknown_source_is_refused() -> None:
    kept, report = build_tier2_slices([(_tier2_row({"source": "not-in-registry"}), None)])
    assert all(not rows for rows in kept.values())
    assert report["refusedByReason"] == {"unknown_source": 1}


def test_first_party_row_needs_consent_and_tenant() -> None:
    row = _tier2_row({"source": "vault", "consent": True})
    row["metadata"] = {"tenantId": "tenant-9", "propertyId": "prop-test"}
    kept, report = build_tier2_slices([(row, None)], consents={"prop-test": True})
    assert len(kept["rag_synthesis"]) == 1
    assert kept["rag_synthesis"][0]["meta"]["consent"] is True
    assert kept["rag_synthesis"][0]["meta"]["tenantId"] == "tenant-9"

    no_consent = _tier2_row({"source": "vault"})
    no_consent["metadata"] = {"tenantId": "tenant-9"}
    kept2, report2 = build_tier2_slices([(no_consent, None)])
    assert all(not rows for rows in kept2.values())
    assert report2["refusedByReason"] == {"missing_consent": 1}


def test_duplicate_content_is_refused() -> None:
    rows = [_tier2_row(), _tier2_row({"url": "https://other.example.com/x"})]
    kept, report = build_tier2_slices([(r, None) for r in rows])
    assert len(kept["rag_synthesis"]) == 1
    assert report["refusedByReason"] == {"duplicate": 1}


def test_golden_content_and_host_are_refused() -> None:
    exact, _fragment = golden_fingerprints(GOLDEN)
    assert exact, "golden set should provide exact fingerprints"
    marker = next(iter(exact))
    golden_rows = [_tier2_row({"messages": [
        {"role": "system", "content": "sys"},
        {"role": "user", "content": marker},
        {"role": "assistant", "content": "answer"},
    ]})]
    # Extract a golden host from the real golden file for the host test.
    golden_host_url = None
    for line in GOLDEN.read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        case = json.loads(line)
        url = str((case.get("input") or {}).get("url") or "")
        if url:
            golden_host_url = url
            break
    assert golden_host_url, "golden set should provide at least one url"
    host_rows = [_tier2_row({"url": golden_host_url})]

    kept, report = build_tier2_slices([(r, None) for r in golden_rows + host_rows])
    assert all(not rows for rows in kept.values())
    assert report["refusedByReason"] == {"golden_content": 1, "golden_host": 1}


def test_pii_is_stripped() -> None:
    row = _tier2_row({
        "messages": [
            {"role": "system", "content": "sys"},
            {"role": "user", "content": "Contact jisan@example.com about the audit."},
            {"role": "assistant", "content": "Will do."},
        ],
    })
    kept, report = build_tier2_slices([(row, None)])
    assert len(kept["rag_synthesis"]) == 1
    user_content = kept["rag_synthesis"][0]["messages"][1]["content"]
    assert "jisan@example.com" not in user_content
    assert report["piiStripped"] == 1


def test_zero_input_run_is_truthful() -> None:
    kept, report = build_tier2_slices([])
    assert all(not rows for rows in kept.values())
    assert report["kept"] == 0
    assert report["totalRead"] == 0
    assert report["refusedTotal"] == 0


def test_main_writes_slices_and_report(tmp_path: Path) -> None:
    src = tmp_path / "in.jsonl"
    rows = [
        _tier2_row(),
        _tier2_row({
            "task": "intent_mapping",
            "url": "https://docs.example.com/intents",
            "messages": [
                {"role": "system", "content": "You are the intent mapping specialist."},
                {"role": "user", "content": "Map the query 'hotels with sauna' to a page type."},
                {"role": "assistant", "content": "Amenity-filtered hotel listing page."},
            ],
        }),
    ]
    _write_jsonl(src, rows)
    out_dir = tmp_path / "build"
    report_path = tmp_path / "tier2.report.json"
    rc = main(["--in", f"{src}=repo-synthetic", "--out-dir", str(out_dir), "--report", str(report_path)])
    assert rc == 0
    report = json.loads(report_path.read_text(encoding="utf-8"))
    assert report["kept"] == 2
    for task in TIER2_JOBS:
        assert (out_dir / f"tier2-{task}.jsonl").is_file()
    rag = [json.loads(line) for line in (out_dir / "tier2-rag_synthesis.jsonl").read_text().splitlines() if line.strip()]
    intent = [json.loads(line) for line in (out_dir / "tier2-intent_mapping.jsonl").read_text().splitlines() if line.strip()]
    assert len(rag) == 1 and len(intent) == 1
    assert report["outputs"]["rag_synthesis"] == str(out_dir / "tier2-rag_synthesis.jsonl")


@pytest.mark.parametrize("task", TIER2_JOBS)
def test_every_tier2_job_is_accepted(task: str) -> None:
    row = _tier2_row({"task": task})
    kept, report = build_tier2_slices([(row, None)])
    assert len(kept[task]) == 1
    assert report["kept"] == 1
