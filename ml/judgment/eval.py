"""Evaluate the outcome ranker against `judgeOutcomes` on a time-ordered holdout.

Decision 2: the app keeps `judgeOutcomes` unless the learned model wins both
sign accuracy and pairwise ranking on the newest rows. The baseline supplies a
de-identified `baselinePredictedNetClicks` per row (exported from the same
outcomes by the TS judgment layer); without it, the result is `not_testable`.
"""

from __future__ import annotations

import argparse
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from .features import band_of, net_clicks_of, sign_of, split_rows
from .predict import predict
from .train import load_rows


def _baseline_prediction(row: Mapping[str, Any]) -> float | None:
    value = row.get("baselinePredictedNetClicks")
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _pairwise_ranking(pairs: list[tuple[float, float]]) -> float | None:
    """Share of non-tied pairs whose predicted direction matches the measured one."""
    comparable = [(predicted, actual) for predicted, actual in pairs if abs(actual) >= 2]
    judged: list[bool] = []
    for i, (predicted_a, actual_a) in enumerate(comparable):
        for predicted_b, actual_b in comparable[i + 1 :]:
            expected = (actual_a > actual_b) - (actual_a < actual_b)
            if expected == 0:
                continue
            observed = (predicted_a > predicted_b) - (predicted_a < predicted_b)
            judged.append(observed == expected)
    if not judged:
        return None
    return round(sum(judged) / len(judged), 4)


def evaluate(model: Mapping[str, Any], rows: list[Mapping[str, Any]]) -> dict[str, Any]:
    _, holdout = split_rows(rows)
    ranking: dict[str, list[tuple[float, float]]] = {"learned": [], "baseline": []}
    sign_correct = {"learned": 0, "baseline": 0}
    band_correct = {"learned": 0, "baseline": 0}
    tested = 0

    for row in holdout:
        actual = net_clicks_of(row)
        result = predict(model, row)
        learned_value = result["estimatedNetClicks"]
        baseline_value = _baseline_prediction(row)
        learned_band = result["band"]
        if learned_band == band_of(actual):
            band_correct["learned"] += 1
        if result["sign"] == sign_of(actual):
            sign_correct["learned"] += 1
        ranking["learned"].append((learned_value, actual))
        if baseline_value is None:
            continue
        tested += 1
        if sign_of(baseline_value) == sign_of(actual):
            sign_correct["baseline"] += 1
        if band_of(baseline_value) == band_of(actual):
            band_correct["baseline"] += 1
        ranking["baseline"].append((baseline_value, actual))

    holdout_size = len(holdout)
    learned_ranking = _pairwise_ranking(ranking["learned"])
    baseline_ranking = _pairwise_ranking(ranking["baseline"])
    learned_sign_accuracy = round(sign_correct["learned"] / max(1, holdout_size), 4)
    baseline_sign_accuracy = round(sign_correct["baseline"] / max(1, tested)) if tested else None
    learned_ranking_value = learned_ranking if learned_ranking is not None else 0.0
    baseline_ranking_value = baseline_ranking if baseline_ranking is not None else 0.0
    testable = tested == holdout_size and holdout_size > 0 and baseline_ranking is not None
    wins = bool(
        testable
        and baseline_sign_accuracy is not None
        and learned_sign_accuracy > baseline_sign_accuracy
        and learned_ranking_value > baseline_ranking_value
    )
    return {
        "generatedAt": model.get("generatedAt"),
        "modelVersion": model.get("modelVersion"),
        "provenance": "estimated",
        "holdoutRows": holdout_size,
        "baselineRows": tested,
        "judgeOutcomes": {
            "signAccuracy": baseline_sign_accuracy,
            "bandAccuracy": round(band_correct["baseline"] / tested, 4) if tested else None,
            "pairwiseRanking": baseline_ranking,
        },
        "learned": {
            "signAccuracy": learned_sign_accuracy,
            "bandAccuracy": round(band_correct["learned"] / max(1, holdout_size), 4),
            "pairwiseRanking": learned_ranking,
        },
        "winner": "learned" if wins else "judgeOutcomes",
        "testable": testable,
        "reason": None
        if testable
        else "No de-identified baseline predictions on every holdout row — cannot compare.",
        "decision": "Keep judgeOutcomes unless learned wins sign accuracy AND pairwise ranking.",
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Compare the outcome ranker with judgeOutcomes")
    parser.add_argument("--outcomes", required=True, help="JSON export of de-identified outcome rows")
    parser.add_argument("--model", required=True, help="Exported model JSON from ml.judgment.train")
    parser.add_argument("--report", help="Optional path to write the JSON report")
    args = parser.parse_args(argv)
    model = json.loads(Path(args.model).read_text(encoding="utf-8"))
    report = evaluate(model, load_rows(args.outcomes))
    text = json.dumps(report, indent=2, sort_keys=True) + "\n"
    if args.report:
        Path(args.report).write_text(text, encoding="utf-8")
    print(text.strip())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
