"""De-identified feature extraction for the v3 outcome ranker.

The only permitted inputs are change kind, page type, pack, magnitude band and
the control-adjusted effect (used as the *label*, never as a predictor —
predicting the effect from itself would be leakage). Any row carrying text,
URLs, queries, property ids or raw prompt/output content is refused.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

MIN_TRAIN_ROWS = 20
MIN_TEST_ROWS = 5
TEST_FRACTION = 0.2

FORBIDDEN_KEYS = frozenset(
    {
        "text",
        "body",
        "content",
        "url",
        "pageUrl",
        "page_url",
        "siteUrl",
        "site_url",
        "query",
        "queries",
        "propertyId",
        "property_id",
        "tenantId",
        "tenant_id",
        "input",
        "prompt",
        "output",
        "candidateOutput",
        "candidate_output",
        "originalOutput",
        "reviewer",
    }
)

ALLOWED_KEYS = frozenset(
    {
        "changeKind",
        "pageType",
        "pack",
        "magnitudeBand",
        "controlAdjustedEffect",
        "baselinePredictedNetClicks",
        "measuredAt",
        "source",
    }
)

#: The judgment ranker trains only on our own measured outcomes. Benchmark or
#: archive sources may be used for evaluation elsewhere, never for this fit.
JUDGMENT_TRAIN_SOURCE = "outcomes"
EVAL_ONLY_SOURCES = frozenset({"geo-bench", "httparchive"})

CATEGORICAL = ("changeKind", "pageType", "pack", "magnitudeBand")
VALID_MAGNITUDE_BANDS = frozenset({"small", "medium", "large"})
VALID_SIGNS = frozenset({"positive", "neutral", "negative"})
VALID_BANDS = frozenset({"small", "medium", "large"})


class DeidentificationError(ValueError):
    """Raised when a row contains anything beyond de-identified features."""


class SourceGateError(ValueError):
    """Raised when an eval-only or unknown source tries to enter training."""


def assert_trainable_source(source: object | None) -> None:
    """Refuse `geo-bench`/`httparchive` and any source except our outcomes."""
    if source is None:
        return
    value = str(source)
    if value in EVAL_ONLY_SOURCES:
        raise SourceGateError(
            f"source {value!r} is eval_only and may never enter ranker training "
            "(use it for evaluation only)"
        )
    if value != JUDGMENT_TRAIN_SOURCE:
        raise SourceGateError(
            f"source {value!r} is not the {JUDGMENT_TRAIN_SOURCE!r} source; "
            "the outcome ranker trains only on our own measured outcomes"
        )


def assert_envelope_source(payload: Mapping[str, Any]) -> None:
    """Check an export envelope's source before its rows are read."""
    assert_trainable_source(payload.get("source"))


def assert_deidentified(row: Mapping[str, Any]) -> None:
    """Recursively refuse forbidden keys, including nested payloads."""

    def walk(value: Any) -> None:
        if isinstance(value, Mapping):
            for key, nested in value.items():
                if str(key) in FORBIDDEN_KEYS:
                    raise DeidentificationError(f"forbidden PII-bearing key: {key}")
                walk(nested)
        elif isinstance(value, (list, tuple)):
            for nested in value:
                walk(nested)

    walk(row)
    unknown = set(row) - ALLOWED_KEYS
    if unknown:
        raise DeidentificationError(f"unknown field(s): {', '.join(sorted(unknown))}")
    assert_trainable_source(row.get("source"))


def sign_of(net_clicks: float) -> str:
    if net_clicks >= 2:
        return "positive"
    if net_clicks <= -2:
        return "negative"
    return "neutral"


def band_of(net_clicks: float) -> str:
    magnitude = abs(net_clicks)
    if magnitude < 5:
        return "small"
    if magnitude < 20:
        return "medium"
    return "large"


def band_midpoint(band: str) -> float:
    return {"small": 2.0, "medium": 10.0, "large": 30.0}[band]


def _as_category(row: Mapping[str, Any], key: str) -> str:
    value = str(row.get(key) or "unknown").strip().lower().replace(" ", "_")
    return value or "unknown"


def extract_features(row: Mapping[str, Any]) -> dict[str, float]:
    """Return a stable one-hot vector. No raw effect value enters the features."""
    assert_deidentified(row)
    magnitude = str(row.get("magnitudeBand") or "unknown").lower()
    if magnitude not in VALID_MAGNITUDE_BANDS:
        raise DeidentificationError(f"invalid magnitudeBand: {magnitude}")
    features: dict[str, float] = {}
    for key in CATEGORICAL:
        features[f"{key}:{_as_category(row, key)}"] = 1.0
    return features


def net_clicks_of(row: Mapping[str, Any]) -> float:
    assert_deidentified(row)
    effect = row.get("controlAdjustedEffect")
    if not isinstance(effect, Mapping):
        raise DeidentificationError("controlAdjustedEffect must be an object")
    value = effect.get("netClicks")
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise DeidentificationError("controlAdjustedEffect.netClicks must be a number")
    return float(value)


def split_rows(rows: list[Mapping[str, Any]]) -> tuple[list[Mapping[str, Any]], list[Mapping[str, Any]]]:
    """Time-ordered split: older rows train, newest rows test. No shuffling."""
    ordered = sorted(rows, key=lambda row: str(row.get("measuredAt") or ""))
    cut = max(1, int(len(ordered) * (1 - TEST_FRACTION)))
    return ordered[:cut], ordered[cut:]
