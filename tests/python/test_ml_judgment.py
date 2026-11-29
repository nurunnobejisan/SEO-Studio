#!/usr/bin/env python3
"""Tests for the de-identified outcome ranker (v3 WP2)."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ml.judgment.eval import evaluate  # noqa: E402
from ml.judgment.features import (  # noqa: E402
    DeidentificationError,
    SourceGateError,
    assert_deidentified,
    assert_envelope_source,
    band_of,
    extract_features,
    net_clicks_of,
    sign_of,
    split_rows,
)
from ml.judgment.predict import predict  # noqa: E402
from ml.judgment.train import InsufficientDataError, load_rows, train  # noqa: E402


def row(index: int, net_clicks: float, baseline: float | None = None) -> dict[str, Any]:
    result: dict[str, Any] = {
        "changeKind": "metadata_generation",
        "pageType": "hotel_landing",
        "pack": "hotel",
        "magnitudeBand": band_of(net_clicks),
        "controlAdjustedEffect": {"netClicks": net_clicks, "netImpressions": 0, "positionGain": 0},
        "measuredAt": f"2026-01-{index + 1:02d}T00:00:00Z",
    }
    if baseline is not None:
        result["baselinePredictedNetClicks"] = baseline
    return result


def rows(count: int, net_clicks: float, baseline: float | None = None) -> list[dict[str, Any]]:
    return [row(index, net_clicks, baseline) for index in range(count)]


def varied_rows(baseline_sign: int) -> list[dict[str, Any]]:
    """Three magnitude bands repeated so ranking can be compared."""
    values = [2, 10, 30] * 10
    return [row(index, value, baseline_sign * value) for index, value in enumerate(values)]


def test_forbidden_keys_are_refused_including_nested_payloads() -> None:
    with pytest.raises(DeidentificationError, match="pageUrl"):
        assert_deidentified({**row(0, 10), "pageUrl": "https://example.com/rooms"})
    with pytest.raises(DeidentificationError, match="url"):
        assert_deidentified(
            {**row(0, 10), "controlAdjustedEffect": {"netClicks": 10, "url": "https://example.com"}}
        )
    with pytest.raises(DeidentificationError, match="unknown"):
        assert_deidentified({**row(0, 10), "unexpected": 1})


def test_eval_only_sources_never_enter_training() -> None:
    for source in ("geo-bench", "httparchive"):
        with pytest.raises(SourceGateError, match="eval_only"):
            assert_deidentified({**row(0, 10), "source": source})
        with pytest.raises(SourceGateError, match="eval_only"):
            assert_envelope_source({"source": source, "rows": []})
        with pytest.raises(SourceGateError, match="eval_only"):
            train([{**item, "source": source} for item in varied_rows(-1)])
    with pytest.raises(SourceGateError, match="not the 'outcomes' source"):
        assert_deidentified({**row(0, 10), "source": "mystery-source"})


def test_own_outcomes_source_is_allowed_and_recorded() -> None:
    data = [{**item, "source": "outcomes"} for item in varied_rows(-1)]
    model = train(data)
    assert model["source"] == "outcomes"
    assert extract_features(data[0])["magnitudeBand:small"] == 1.0


def test_an_eval_only_export_envelope_is_refused_at_load(tmp_path: Path) -> None:
    path = tmp_path / "bad-export.json"
    path.write_text('{"source": "geo-bench", "rows": []}', encoding="utf-8")
    with pytest.raises(SourceGateError, match="eval_only"):
        load_rows(path)


def test_features_are_categorical_only_and_effect_is_not_a_feature() -> None:
    features = extract_features(row(0, 37))
    assert features == {
        "changeKind:metadata_generation": 1.0,
        "pageType:hotel_landing": 1.0,
        "pack:hotel": 1.0,
        "magnitudeBand:large": 1.0,
    }
    assert net_clicks_of(row(0, 37)) == 37
    assert sign_of(0) == "neutral"


def test_split_is_time_ordered_without_shuffling() -> None:
    shuffled = [row(9, 1), row(0, 1), row(5, 1)]
    train_rows, test_rows = split_rows(shuffled)
    assert train_rows[0]["measuredAt"] == "2026-01-01T00:00:00Z"
    assert test_rows[0]["measuredAt"] == "2026-01-10T00:00:00Z"


def test_training_refuses_too_little_data() -> None:
    with pytest.raises(InsufficientDataError):
        train(rows(10, 10))


def test_learned_model_beats_a_wrong_baseline_on_the_holdout() -> None:
    data = varied_rows(baseline_sign=-1)
    model = train(data, now="2026-02-01T00:00:00Z")
    assert model["trainRows"] == 24
    assert model["holdoutRows"] == 6
    result = predict(model, data[-1])
    assert result["sign"] == "positive"
    assert result["band"] == "large"
    assert result["estimatedNetClicks"] == 30
    assert result["provenance"] == "estimated"
    report = evaluate(model, data)
    assert report["testable"] is True
    assert report["winner"] == "learned"
    assert report["learned"]["signAccuracy"] == 1.0
    assert report["learned"]["pairwiseRanking"] == 1.0
    assert report["judgeOutcomes"]["signAccuracy"] == 0.0
    assert report["judgeOutcomes"]["pairwiseRanking"] == 0.0


def test_correct_baseline_keeps_judge_outcomes() -> None:
    data = varied_rows(baseline_sign=1)
    model = train(data)
    report = evaluate(model, data)
    assert report["winner"] == "judgeOutcomes"
    assert report["learned"]["signAccuracy"] == report["judgeOutcomes"]["signAccuracy"]
    assert report["learned"]["pairwiseRanking"] == report["judgeOutcomes"]["pairwiseRanking"]


def test_missing_baseline_is_not_testable() -> None:
    data = varied_rows(baseline_sign=0)
    data = [{key: value for key, value in item.items() if key != "baselinePredictedNetClicks"} for item in data]
    report = evaluate(train(data), data)
    assert report["testable"] is False
    assert report["winner"] == "judgeOutcomes"
    assert "cannot compare" in report["reason"]
