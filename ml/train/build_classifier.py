"""Page-type classifier dataset builder + honest fit report (v2 WP5, D-040).

Two subcommands around the existing v1 classifier
(``ml/retrieve/classifier.py``), closing its training-discipline gap:

- ``build`` — gate, dedupe, PII-strip and host-split labelled ``MlExample``
  rows into ``data/build/classifier-train.jsonl`` +
  ``data/build/classifier-eval.jsonl`` plus
  ``data/build/classifier-split.report.json``. The v1 CLI trains on one file
  with no split, so nothing stops someone from "evaluating" on training rows.
- ``fit`` — train on the train split only, evaluate on the eval split only,
  and write ``data/build/classifier-fit.report.json`` with macro-F1,
  per-class precision/recall/F1 and the confusion matrix. When the eval
  split is too small to score honestly the report records ``macroF1: null``
  with a reason instead of inventing a number.

Gates (D-040): explicit source allowlist — ``commoncrawl`` is excluded
because its licence is unresolved (D-038 proposal only) and
``repo-synthetic`` is excluded entirely because rule 6 forbids synthetic rows
in any classifier train split (stricter than the SFT builder, which allows
human-reviewed synthetic rows for chat data). First-party sources need
consent + tenantId. Golden hosts are excluded. Weights are written to
``data/build/`` only (gitignored — rule 4: never commit weights).

Standard library + existing ``ml/`` helpers only (D-014).
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
from collections import Counter
from collections.abc import Iterable, Mapping, Sequence
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

from ml.clean.pii import strip_pii
from ml.registry import LicenceError, load_registry
from ml.retrieve.classifier import (
    confusion_matrix,
    extract_features,
    macro_f1,
    predict,
    save_model,
    train,
)

from .build_sft import assign_host_split, extract_registrable_host, load_golden_hosts
from .config import FIRST_PARTY_SOURCES
from .consent import is_consented, load_consents, property_id_of
from .dataset import DEFAULT_GOLDEN
from .errors import DatasetError

__all__ = [
    "CLASSIFIER_ALLOWED_SOURCES",
    "MIN_EVAL_ROWS_FOR_SCORE",
    "gate_classifier_row",
    "build_classifier_split",
    "fit_classifier",
    "per_class_metrics",
    "main",
]

REPO_ROOT = Path(__file__).resolve().parents[2]
BUILD_DIR = REPO_ROOT / "data" / "build"
DEFAULT_TRAIN = BUILD_DIR / "classifier-train.jsonl"
DEFAULT_EVAL = BUILD_DIR / "classifier-eval.jsonl"
DEFAULT_SPLIT_REPORT = BUILD_DIR / "classifier-split.report.json"
DEFAULT_FIT_REPORT = BUILD_DIR / "classifier-fit.report.json"
DEFAULT_MODEL = BUILD_DIR / "classifier-model.json"

#: Sources the classifier may train from. ``commoncrawl`` is excluded while
#: its licence is unresolved (D-038 — proposal only); ``repo-synthetic`` and
#: ``httparchive``/benchmarks are excluded (rule 6 / not trainable).
CLASSIFIER_ALLOWED_SOURCES = frozenset({
    "wdc-2024",
    "wdc-tables-2023",
    "lighthouse-labels",
    "schemaorg",
    "osm-hotels",
    "wikidata",
    "google-search-central",
    "vault",
    "patches",
    "triples",
})

#: Below this many eval rows (or with fewer than two true labels) the fit
#: report refuses to print a score — ``macroF1: null`` with a reason.
MIN_EVAL_ROWS_FOR_SCORE = 10


def _row_fingerprint(row: Mapping[str, Any]) -> str:
    payload = json.dumps(
        {"input": row.get("input"), "pageType": (row.get("output") or {}).get("pageType")},
        sort_keys=True,
        default=str,
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def gate_classifier_row(
    row: Mapping[str, Any],
    *,
    golden_hosts: frozenset,
    consents: Optional[Mapping[str, bool]] = None,
) -> tuple[Optional[dict[str, Any]], Optional[str]]:
    """Gate one labelled row; returns ``(clean_row, refusal_reason)``.

    The row is never mutated — a clean copy is returned when it passes.
    """
    source = str(row.get("source") or "").strip()
    if not source:
        return None, "missing_source"
    if source not in CLASSIFIER_ALLOWED_SOURCES:
        return None, "disallowed_source"
    if row.get("synthetic") is True:
        # Rule 6: synthetic rows never enter a classifier train split.
        return None, "synthetic_row"
    try:
        registry = load_registry()
        registry.assert_trainable(source, "train")
    except LicenceError:
        return None, "not_trainable"
    except Exception:
        return None, "unknown_source"

    consent_property_id = property_id_of(row)
    if source in FIRST_PARTY_SOURCES:
        if row.get("consent") is not True:
            return None, "missing_consent"
        if not str(row.get("tenantId") or "").strip():
            return None, "missing_tenant"
        consent_state = dict(consents) if consents is not None else load_consents()
        if not consent_property_id or not is_consented(consent_property_id, consent_state):
            return None, "property_consent_missing_or_revoked"

    example_input = row.get("input")
    if not isinstance(example_input, Mapping) or not example_input:
        return None, "missing_input"
    page_type = (row.get("output") or {}).get("pageType")
    if not isinstance(page_type, str) or not page_type.strip():
        return None, "missing_page_type"

    url = str(example_input.get("url") or "").strip()
    host_key = extract_registrable_host(url)
    if host_key and host_key in golden_hosts:
        return None, "golden_host"

    clean = dict(row)
    if consent_property_id:
        clean["propertyId"] = consent_property_id
    clean["input"] = strip_pii(dict(example_input))
    clean["output"] = dict(row.get("output") or {})
    clean["source"] = source
    clean["splitMeta"] = {
        "hostHash": assign_host_split(host_key or f"content:{_row_fingerprint(row)}")[1],
    }
    return clean, None


def build_classifier_split(
    rows: Iterable[tuple[Mapping[str, Any], Optional[str]]],
    *,
    golden_path: Path = DEFAULT_GOLDEN,
    consent_path: Optional[Path] = None,
    consents: Optional[Mapping[str, bool]] = None,
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    """Gate + dedupe + host-split labelled rows into train/eval lists."""
    golden_hosts, _golden_domain_hashes = load_golden_hosts(golden_path)
    consent_state = dict(consents) if consents is not None else load_consents(consent_path)

    splits: dict[str, list[dict[str, Any]]] = {"train": [], "eval": []}
    refused_by_reason: Counter = Counter()
    by_source: dict[str, Counter] = {}
    by_page_type: dict[str, Counter] = {"train": Counter(), "eval": Counter()}
    seen: set = set()
    pii_stripped = 0
    train_hosts: set = set()
    eval_hosts: set = set()

    for raw, _default_source in rows:
        clean, reason = gate_classifier_row(
            raw, golden_hosts=golden_hosts, consents=consent_state
        )
        source = str(raw.get("source") or "").strip() or "unknown"
        bucket = by_source.setdefault(source, Counter())
        if clean is None:
            refused_by_reason[reason or "unknown"] += 1
            bucket["refused"] += 1
            continue

        fingerprint = _row_fingerprint(clean)
        if fingerprint in seen:
            refused_by_reason["duplicate"] += 1
            bucket["refused"] += 1
            continue
        seen.add(fingerprint)

        before = json.dumps(raw.get("input"), sort_keys=True, default=str)
        after = json.dumps(clean["input"], sort_keys=True, default=str)
        if before != after:
            pii_stripped += 1

        host_key = extract_registrable_host(str(clean["input"].get("url") or "").strip())
        split, host_hash = assign_host_split(host_key or f"content:{fingerprint}")
        if split == "train":
            train_hosts.add(host_hash)
        else:
            eval_hosts.add(host_hash)
        clean["splitMeta"]["split"] = split
        splits[split].append(clean)
        bucket[split] += 1
        bucket["kept"] += 1
        by_page_type[split][str((clean.get("output") or {}).get("pageType"))] += 1

    overlap = train_hosts & eval_hosts
    if overlap:
        raise DatasetError(f"host overlap between train and eval splits: {sorted(overlap)[:5]}")

    total_kept = len(splits["train"]) + len(splits["eval"])
    report: dict[str, Any] = {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "kind": "classifier-split",
        "totalRead": total_kept + sum(refused_by_reason.values()),
        "kept": total_kept,
        "trainRows": len(splits["train"]),
        "evalRows": len(splits["eval"]),
        "refusedTotal": sum(refused_by_reason.values()),
        "refusedByReason": dict(refused_by_reason),
        "bySource": {s: dict(c) for s, c in by_source.items()},
        "pageTypes": {
            split: dict(counter) for split, counter in by_page_type.items()
        },
        "piiStripped": pii_stripped,
        "consentedPropertyCount": sum(1 for granted in consent_state.values() if granted),
        "hostOverlapCount": 0,
        "golden": str(golden_path),
    }
    return splits, report


def per_class_metrics(y_true: Sequence[str], y_pred: Sequence[str]) -> dict[str, dict[str, float]]:
    """Per-class precision/recall/F1 from paired label sequences."""
    labels = sorted(set(y_true) | set(y_pred))
    out: dict[str, dict[str, float]] = {}
    # zip(strict=) is unavailable on py3.9; sequences are always equal-length here.
    pairs = list(zip(y_true, y_pred))  # noqa: B905 (py3.9: no strict=)
    for label in labels:
        tp = sum(1 for t, p in pairs if t == label and p == label)
        fp = sum(1 for t, p in pairs if t != label and p == label)
        fn = sum(1 for t, p in pairs if t == label and p != label)
        precision = tp / (tp + fp) if (tp + fp) else 0.0
        recall = tp / (tp + fn) if (tp + fn) else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0.0
        out[label] = {"precision": round(precision, 4), "recall": round(recall, 4), "f1": round(f1, 4)}
    return out


def _load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = line.strip()
        if not line:
            continue
        try:
            obj = json.loads(line)
        except json.JSONDecodeError as exc:
            raise DatasetError(f"{path}:{line_no}: invalid JSON: {exc}") from exc
        if not isinstance(obj, dict):
            raise DatasetError(f"{path}:{line_no}: expected JSON object")
        rows.append(obj)
    return rows


def fit_classifier(
    train_rows: Sequence[Mapping[str, Any]],
    eval_rows: Sequence[Mapping[str, Any]],
    *,
    epochs: int = 80,
) -> tuple[Optional[dict[str, Any]], dict[str, Any]]:
    """Train on the train split, score on the eval split; never both on one.

    Returns ``(model_or_None, report)``. A model is only returned when the
    train split is trainable; the score is only computed when the eval split
    is large enough and label-disjoint from the train split.
    """
    train_pairs = [
        (extract_features(row.get("input") or {}), str((row.get("output") or {}).get("pageType")))
        for row in train_rows
    ]
    eval_labels = [str((row.get("output") or {}).get("pageType")) for row in eval_rows]

    train_fingerprints = {_row_fingerprint(row) for row in train_rows}
    eval_fingerprints = {_row_fingerprint(row) for row in eval_rows}
    overlap = train_fingerprints & eval_fingerprints

    report: dict[str, Any] = {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "kind": "classifier-fit",
        "trainRows": len(train_rows),
        "evalRows": len(eval_rows),
        "trainPageTypes": sorted({label for _, label in train_pairs}),
        "evalPageTypes": sorted(set(eval_labels)),
        "trainEvalOverlap": len(overlap),
    }

    model: Optional[dict[str, Any]] = None
    if len(train_rows) == 0:
        report["macroF1"] = None
        report["scoreReason"] = "no_train_rows"
        return None, report
    if len({label for _, label in train_pairs}) < 2:
        report["macroF1"] = None
        report["scoreReason"] = "train_split_needs_two_page_types"
        return None, report
    if overlap:
        report["macroF1"] = None
        report["scoreReason"] = "train_eval_overlap"
        return None, report

    model = train(train_pairs, epochs=epochs)

    if len(eval_rows) < MIN_EVAL_ROWS_FOR_SCORE:
        report["macroF1"] = None
        report["scoreReason"] = f"eval_rows_below_{MIN_EVAL_ROWS_FOR_SCORE}"
        report["modelTrained"] = True
        return model, report
    if len(set(eval_labels)) < 2:
        report["macroF1"] = None
        report["scoreReason"] = "eval_split_needs_two_page_types"
        report["modelTrained"] = True
        return model, report

    y_pred = [predict(model, row.get("input") or {}) for row in eval_rows]
    report["macroF1"] = round(macro_f1(eval_labels, y_pred), 4)
    report["perClass"] = per_class_metrics(eval_labels, y_pred)
    report["confusionMatrix"] = confusion_matrix(eval_labels, y_pred)
    report["scoreSource"] = "eval_split_only"
    return model, report


def _write_jsonl(path: Path, rows: Sequence[Mapping[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = "\n".join(json.dumps(r, ensure_ascii=False, sort_keys=True) for r in rows)
    path.write_text((payload + "\n") if payload else "", encoding="utf-8")


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Build gated classifier train/eval splits and honest fit reports"
    )
    sub = parser.add_subparsers(dest="command", required=True)

    build_parser = sub.add_parser("build", help="gate + host-split labelled rows")
    build_parser.add_argument(
        "--in", dest="inputs", action="append", required=True, metavar="PATH[=SOURCE_ID]"
    )
    build_parser.add_argument("--train-out", type=Path, default=DEFAULT_TRAIN)
    build_parser.add_argument("--eval-out", type=Path, default=DEFAULT_EVAL)
    build_parser.add_argument("--report", type=Path, default=DEFAULT_SPLIT_REPORT)
    build_parser.add_argument("--golden", type=Path, default=DEFAULT_GOLDEN)
    build_parser.add_argument(
        "--consent-file",
        type=Path,
        default=None,
        help="Override the per-property training-consent JSONL path",
    )

    fit_parser = sub.add_parser("fit", help="train on train split, score on eval split")
    fit_parser.add_argument("--train", type=Path, default=DEFAULT_TRAIN)
    fit_parser.add_argument("--eval", dest="eval_path", type=Path, default=DEFAULT_EVAL)
    fit_parser.add_argument("--model-out", type=Path, default=DEFAULT_MODEL)
    fit_parser.add_argument("--report", type=Path, default=DEFAULT_FIT_REPORT)
    fit_parser.add_argument("--epochs", type=int, default=80)

    args = parser.parse_args(list(argv) if argv is not None else None)

    try:
        if args.command == "build":
            from .build_sft import _load_input_rows

            rows = _load_input_rows(args.inputs)
            splits, report = build_classifier_split(
                rows, golden_path=args.golden, consent_path=args.consent_file
            )
            _write_jsonl(args.train_out, splits["train"])
            _write_jsonl(args.eval_out, splits["eval"])
            args.report.parent.mkdir(parents=True, exist_ok=True)
            args.report.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
            print(
                f"train={report['trainRows']} eval={report['evalRows']} "
                f"refused={report['refusedTotal']} -> {args.train_out.parent}"
            )
            return 0

        train_rows = _load_jsonl(args.train)
        eval_rows = _load_jsonl(args.eval_path)
        model, report = fit_classifier(train_rows, eval_rows, epochs=args.epochs)
        if model is not None:
            save_model(model, args.model_out)
            report["model"] = str(args.model_out)
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        if report.get("macroF1") is None:
            print(f"no score: {report.get('scoreReason')} (report -> {args.report})")
        else:
            print(f"macro-F1: {report['macroF1']} on {report['evalRows']} eval rows (eval split only)")
        return 0
    except (DatasetError, LicenceError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    except ValueError as exc:
        # classifier.train raises ValueError on non-trainable splits.
        print(f"error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
