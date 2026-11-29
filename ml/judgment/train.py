"""Train the de-identified outcome ranker (stdlib only).

An averaged-perceptron predicts the sign and band of a control-adjusted effect.
It ships only as an export produced by an operator; no model is committed and
nothing is promoted automatically.
"""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .features import (
    JUDGMENT_TRAIN_SOURCE,
    MIN_TEST_ROWS,
    MIN_TRAIN_ROWS,
    assert_envelope_source,
    band_of,
    extract_features,
    net_clicks_of,
    sign_of,
    split_rows,
)

MODEL_VERSION = "outcome-ranker-v1"


class InsufficientDataError(ValueError):
    pass


def _dot(weights: Mapping[str, float], features: Mapping[str, float]) -> float:
    return sum(weights.get(key, 0.0) * value for key, value in features.items())


def _fit_one_vs_rest(
    rows: list[Mapping[str, Any]], label_of: Any, epochs: int = 6
) -> dict[str, dict[str, float]]:
    labels = sorted({label_of(net_clicks_of(row)) for row in rows})
    weights: dict[str, dict[str, float]] = {
        label: defaultdict(float) for label in labels
    }
    totals: dict[str, dict[str, float]] = {label: defaultdict(float) for label in labels}
    counts: dict[str, int] = defaultdict(int)
    for _ in range(epochs):
        for row in rows:
            features = extract_features(row)
            actual = label_of(net_clicks_of(row))
            for label in labels:
                target = 1.0 if label == actual else -1.0
                score = _dot(weights[label], features)
                if target * score <= 0:
                    for key, value in features.items():
                        weights[label][key] += target * value
                counts[label] += 1
                for key in features:
                    totals[label][key] += weights[label][key] * counts[label]
    # Average weights are more stable on tiny samples than the final iterate.
    return {
        label: {
            key: total / counts[label] if counts[label] else 0.0
            for key, total in totals[label].items()
        }
        for label in labels
    }


def train(rows: list[Mapping[str, Any]], now: str | None = None) -> dict[str, Any]:
    """Train on older rows; keep newer rows untouched for `eval.py`."""
    train_rows, test_rows = split_rows(rows)
    if len(train_rows) < MIN_TRAIN_ROWS or len(test_rows) < MIN_TEST_ROWS:
        raise InsufficientDataError(
            f"need >= {MIN_TRAIN_ROWS} train and >= {MIN_TEST_ROWS} holdout rows; "
            f"got {len(train_rows)}/{len(test_rows)}"
        )
    for row in train_rows:
        net_clicks_of(row)  # validate every label source before fitting
        extract_features(row)
    return {
        "modelVersion": MODEL_VERSION,
        "generatedAt": now,
        "source": JUDGMENT_TRAIN_SOURCE,
        "deidentified": True,
        "features": ["changeKind", "pageType", "pack", "magnitudeBand"],
        "labelSource": "controlAdjustedEffect.netClicks",
        "signWeights": _fit_one_vs_rest(train_rows, sign_of),
        "bandWeights": _fit_one_vs_rest(train_rows, band_of),
        "trainRows": len(train_rows),
        "holdoutRows": len(test_rows),
        "provenance": "estimated",
        "evaluation": "time-ordered holdout; see ml/judgment/eval.py",
    }


def load_rows(path: str | Path) -> list[Mapping[str, Any]]:
    payload = json.loads(Path(path).read_text(encoding="utf-8"))
    if isinstance(payload, Mapping):
        assert_envelope_source(payload)
    rows = payload.get("rows") if isinstance(payload, Mapping) else payload
    if not isinstance(rows, list):
        raise ValueError("outcomes file needs a `rows` array")
    return [row for row in rows if isinstance(row, Mapping)]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Train the de-identified outcome ranker")
    parser.add_argument("--outcomes", required=True, help="JSON export of de-identified outcome rows")
    parser.add_argument("--out", required=True, help="Where to write the exported model JSON")
    parser.add_argument("--now", help="ISO timestamp for provenance")
    args = parser.parse_args(argv)
    try:
        model = train(load_rows(args.outcomes), args.now)
    except (InsufficientDataError, ValueError) as error:
        parser.error(str(error))
    Path(args.out).write_text(json.dumps(model, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(
        f"trained {model['modelVersion']} on {model['trainRows']} rows; "
        f"{model['holdoutRows']} held out; provenance={model['provenance']}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
