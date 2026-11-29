"""WS2 PR 2c2 — governance checks for the unreviewed Bengali golden queue."""

from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BN_CASES = ROOT / "ml" / "eval" / "golden_v2" / "bn" / "cases.jsonl"

BENGALI = re.compile(r"[\u0980-\u09ff]")
LATIN_WORDS = re.compile(r"[A-Za-z]{2,}")


def test_bn_queue_is_unreviewed_and_synthetic_only() -> None:
    rows = [json.loads(line) for line in BN_CASES.read_text(encoding="utf-8").splitlines() if line.strip()]

    assert len(rows) >= 30
    assert len({row["id"] for row in rows}) == len(rows)
    assert len({row["input"]["domainHash"] for row in rows}) == len(rows)

    for row in rows:
        assert row["task"] == "metadata_generation_bn"
        assert row["split"] == "eval"
        assert row["source"] == "repo-synthetic"
        assert row["licence"] == "Own"
        assert row["synthetic"] is True
        assert row["provenance"] == "estimated"
        assert row["humanReviewed"] is False
        assert row["reviewStatus"] == "pending_human_review"
        assert "reviewedBy" not in row
        assert row["input"]["url"].endswith(".test/")
        assert set(row["output"]) == {"title", "description"}
        assert not BENGALI.search(row["note"]) or row["input"]["language"] == "bn"


def test_bn_output_script_matches_the_declared_locale() -> None:
    rows = [json.loads(line) for line in BN_CASES.read_text(encoding="utf-8").splitlines() if line.strip()]

    for row in rows:
        text = f'{row["output"]["title"]} {row["output"]["description"]}'
        if row["input"]["language"] == "bn":
            assert BENGALI.search(text)
        else:
            assert row["input"]["language"] == "bn-Latn"
            assert LATIN_WORDS.search(text)
            assert not BENGALI.search(text)
