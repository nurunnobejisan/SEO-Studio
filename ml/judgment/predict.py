"""Inference for the exported outcome ranker.

Only `predict` is ported to TypeScript (`src/core/judgment/learned.ts`), so this
module stays deliberately small. A prediction is always `estimated`.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from .features import band_midpoint, extract_features


def _argmax(weights: Mapping[str, Mapping[str, float]], features: Mapping[str, float]) -> tuple[str, float, float]:
    scores = {
        label: sum(weights_for_label.get(key, 0.0) * value for key, value in features.items())
        for label, weights_for_label in weights.items()
    }
    best = max(scores, key=lambda label: (scores[label], label))
    ordered = sorted(scores.values(), reverse=True)
    margin = ordered[0] - (ordered[1] if len(ordered) > 1 else 0.0)
    return best, scores[best], margin


def predict(model: Mapping[str, Any], row: Mapping[str, Any]) -> dict[str, Any]:
    """Predict sign + band for one de-identified row (never a page-level claim)."""
    features = extract_features(row)
    sign, sign_score, sign_margin = _argmax(model["signWeights"], features)
    band, band_score, band_margin = _argmax(model["bandWeights"], features)
    return {
        "sign": sign,
        "band": band,
        "estimatedNetClicks": band_midpoint(band),
        "signScore": round(sign_score, 4),
        "bandScore": round(band_score, 4),
        "confidence": "low" if min(sign_margin, band_margin) < 0.5 else "medium",
        "provenance": "estimated",
    }
