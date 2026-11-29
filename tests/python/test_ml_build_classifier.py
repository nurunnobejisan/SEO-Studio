"""Tests for the classifier split builder + honest fit report (WP5, D-040).

Covers:
- gating: allowed sources pass; commoncrawl / repo-synthetic / synthetic rows
  are refused; missing pageType/input refused; first-party consent+tenant;
  golden hosts refused; PII stripped from input text;
- splitting: deterministic per-host split, dedupe, truthful zero-input report,
  no host leakage between train and eval;
- fit: no score without two train page types; no score on train/eval overlap;
  no score below MIN_EVAL_ROWS_FOR_SCORE; real score only from the eval split;
- CLI: build + fit end to end; model weights land in gitignored data/build.
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT))

from ml.train.build_classifier import (  # noqa: E402
    BUILD_DIR,
    MIN_EVAL_ROWS_FOR_SCORE,
    build_classifier_split,
    fit_classifier,
    gate_classifier_row,
    main,
    per_class_metrics,
)
from ml.train.dataset import golden_fingerprints  # noqa: E402
from ml.train.errors import DatasetError  # noqa: E402

GOLDEN = REPO_ROOT / "ml" / "eval" / "golden" / "cases.jsonl"


def _row(overrides: dict | None = None) -> dict:
    row = {
        "source": "wdc-2024",
        "input": {
            "url": "https://hotel.example/rooms",
            "text": "Hotel Aurora offers 12 rooms and a sauna.",
            "measured": {"wordCount": 120, "h1Count": 1},
        },
        "output": {"pageType": "hotel_homepage"},
    }
    row.update(overrides or {})
    return row


# --------------------------------------------------------------- gating ---


def test_allowed_row_passes_gate() -> None:
    clean, reason = gate_classifier_row(_row(), golden_hosts=frozenset())
    assert reason is None
    assert clean is not None
    assert clean["source"] == "wdc-2024"
    assert clean["splitMeta"]["hostHash"]


def test_commoncrawl_is_refused_d038() -> None:
    _, reason = gate_classifier_row(_row({"source": "commoncrawl"}), golden_hosts=frozenset())
    assert reason == "disallowed_source"


def test_repo_synthetic_is_refused_rule6() -> None:
    _, reason = gate_classifier_row(_row({"source": "repo-synthetic"}), golden_hosts=frozenset())
    assert reason == "disallowed_source"


def test_synthetic_flag_is_refused_even_for_allowed_source() -> None:
    _, reason = gate_classifier_row(_row({"synthetic": True}), golden_hosts=frozenset())
    assert reason == "synthetic_row"


def test_missing_page_type_is_refused() -> None:
    row = _row()
    del row["output"]["pageType"]
    _, reason = gate_classifier_row(row, golden_hosts=frozenset())
    assert reason == "missing_page_type"


def test_missing_input_is_refused() -> None:
    _, reason = gate_classifier_row(_row({"input": {}}), golden_hosts=frozenset())
    assert reason == "missing_input"


def test_first_party_needs_consent_and_tenant() -> None:
    _, reason = gate_classifier_row(_row({"source": "vault"}), golden_hosts=frozenset())
    assert reason == "missing_consent"
    clean, reason = gate_classifier_row(
        _row({"source": "vault", "consent": True, "tenantId": "tenant-1"}),
        golden_hosts=frozenset(),
    )
    assert reason is None and clean is not None


def test_golden_host_is_refused() -> None:
    exact, _fragment = golden_fingerprints(GOLDEN)
    assert exact
    marker = next(iter(exact))
    _, reason = gate_classifier_row(
        _row({"input": {"text": marker, "url": "https://plain.example/"}}),
        golden_hosts=frozenset({"plain.example"}),
    )
    assert reason == "golden_host"


def test_pii_in_input_text_is_stripped() -> None:
    row = _row({"input": {**_row()["input"], "text": "Email jisan@example.com for rates."}})
    clean, reason = gate_classifier_row(row, golden_hosts=frozenset())
    assert reason is None and clean is not None
    assert "jisan@example.com" not in clean["input"]["text"]


# -------------------------------------------------------------- splitting --


def test_same_host_always_lands_in_one_split() -> None:
    rows = [
        (_row({"input": {**_row()["input"], "text": f"variant {i}"}}), None)
        for i in range(5)
    ]
    splits, report = build_classifier_split(rows)
    total = report["trainRows"] + report["evalRows"]
    assert total == 5
    assert report["hostOverlapCount"] == 0


def test_duplicate_rows_are_refused() -> None:
    splits, report = build_classifier_split([(_row(), None), (_row(), None)])
    assert report["trainRows"] + report["evalRows"] == 1
    assert report["refusedByReason"] == {"duplicate": 1}
    assert len(splits["train"]) + len(splits["eval"]) == 1


def test_zero_input_split_is_truthful() -> None:
    splits, report = build_classifier_split([])
    assert splits == {"train": [], "eval": []}
    assert report["kept"] == 0 and report["totalRead"] == 0


def test_split_never_raises_on_empty_and_reports_page_types() -> None:
    splits, report = build_classifier_split([(_row(), None)])
    assert report["pageTypes"]["train"] or report["pageTypes"]["eval"]


def test_host_leakage_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    import ml.train.build_classifier as mod

    monkeypatch.setattr(mod, "assign_host_split", lambda key: ("train", "samehash") if "alpha" in key else ("eval", "samehash"))
    rows = [
        (_row({"input": {"url": "https://alpha.example/"}}), None),
        (_row({"input": {"url": "https://beta.example/"}}), None),
    ]
    with pytest.raises(DatasetError, match="host overlap"):
        build_classifier_split(rows)


# ----------------------------------------------------------------- fit ----


def _labelled(page_type: str, token: str, index: int) -> dict:
    return {
        "source": "wdc-2024",
        "input": {
            "url": f"https://{page_type}.example/{index}",
            "text": f"{token} content number {index}",
            "measured": {"wordCount": 100 + index},
        },
        "output": {"pageType": page_type},
    }


def _train_eval_fixtures() -> tuple[list[dict], list[dict]]:
    train_rows = [_labelled("hotel_homepage", "hotel booking rooms", i) for i in range(20)]
    train_rows += [_labelled("blog_post", "recipe cooking kitchen", i) for i in range(20)]
    eval_rows = [_labelled("hotel_homepage", "hotel booking rooms", i) for i in range(100, 106)]
    eval_rows += [_labelled("blog_post", "recipe cooking kitchen", i) for i in range(200, 206)]
    return train_rows, eval_rows


def test_fit_happy_path_scores_from_eval_split_only() -> None:
    train_rows, eval_rows = _train_eval_fixtures()
    model, report = fit_classifier(train_rows, eval_rows)
    assert model is not None
    assert isinstance(report["macroF1"], float)
    assert report["scoreSource"] == "eval_split_only"
    assert report["trainEvalOverlap"] == 0
    assert set(report["perClass"]) == {"hotel_homepage", "blog_post"}


def test_fit_without_two_train_page_types_refuses_score() -> None:
    train_rows = [_labelled("hotel_homepage", "hotel rooms", i) for i in range(10)]
    _, eval_rows = _train_eval_fixtures()
    model, report = fit_classifier(train_rows, eval_rows)
    assert model is None
    assert report["macroF1"] is None
    assert report["scoreReason"] == "train_split_needs_two_page_types"


def test_fit_with_train_eval_overlap_refuses_score() -> None:
    train_rows, _ = _train_eval_fixtures()
    model, report = fit_classifier(train_rows, list(train_rows[:5]))
    assert model is None
    assert report["macroF1"] is None
    assert report["scoreReason"] == "train_eval_overlap"
    assert report["trainEvalOverlap"] == 5


def test_fit_below_min_eval_rows_refuses_score() -> None:
    train_rows, eval_rows = _train_eval_fixtures()
    model, report = fit_classifier(train_rows, eval_rows[: MIN_EVAL_ROWS_FOR_SCORE - 1])
    assert model is not None, "model still trains; only the score is withheld"
    assert report["macroF1"] is None
    assert report["scoreReason"] == f"eval_rows_below_{MIN_EVAL_ROWS_FOR_SCORE}"
    assert report["modelTrained"] is True


def test_fit_zero_train_rows_is_truthful() -> None:
    _, eval_rows = _train_eval_fixtures()
    model, report = fit_classifier([], eval_rows)
    assert model is None
    assert report["macroF1"] is None
    assert report["scoreReason"] == "no_train_rows"


def test_per_class_metrics_edges() -> None:
    metrics = per_class_metrics(["a", "a", "b"], ["a", "b", "b"])
    assert metrics["a"]["recall"] == 0.5
    assert metrics["b"]["recall"] == 1.0


# ------------------------------------------------------------------ CLI ---


def test_cli_build_then_fit_end_to_end(tmp_path: Path) -> None:
    train_rows, eval_rows = _train_eval_fixtures()
    src = tmp_path / "rows.jsonl"
    src.write_text(
        "\n".join(json.dumps(r, sort_keys=True) for r in train_rows + eval_rows) + "\n",
        encoding="utf-8",
    )
    train_out = tmp_path / "classifier-train.jsonl"
    eval_out = tmp_path / "classifier-eval.jsonl"
    split_report = tmp_path / "split.report.json"
    rc = main([
        "build", "--in", f"{src}=wdc-2024",
        "--train-out", str(train_out), "--eval-out", str(eval_out),
        "--report", str(split_report),
    ])
    assert rc == 0
    split = json.loads(split_report.read_text())
    assert split["trainRows"] + split["evalRows"] == 52

    model_out = tmp_path / "classifier-model.json"
    fit_report = tmp_path / "fit.report.json"
    rc = main([
        "fit", "--train", str(train_out), "--eval", str(eval_out),
        "--model-out", str(model_out), "--report", str(fit_report),
    ])
    assert rc == 0
    report = json.loads(fit_report.read_text())
    assert report["macroF1"] is None or isinstance(report["macroF1"], float)


def test_fit_report_records_the_085_gate_without_inventing_a_score() -> None:
    from ml.retrieve.classifier import CLASSIFIER_GATE_MACRO_F1
    from ml.train.build_classifier import fit_classifier

    _model, unmeasured = fit_classifier([], [])
    assert unmeasured["gateMacroF1"] == 0.85
    assert CLASSIFIER_GATE_MACRO_F1 == 0.85
    assert unmeasured["macroF1"] is None
    assert unmeasured["gatePassed"] is None, "no score must never read as a pass"

    train_rows = [
        _row({"output": {"pageType": "hotel_homepage"}, "input": {"url": f"https://h{i}.example/", "text": f"hotel {i} rooms"}})
        for i in range(6)
    ] + [
        _row({"output": {"pageType": "faq"}, "input": {"url": f"https://f{i}.example/faq", "text": f"question {i} answer"}})
        for i in range(6)
    ]
    eval_rows = [
        _row({"output": {"pageType": "hotel_homepage"}, "input": {"url": f"https://eval-h{i}.example/", "text": f"rooms suite {i}"}})
        for i in range(6)
    ] + [
        _row({"output": {"pageType": "faq"}, "input": {"url": f"https://eval-f{i}.example/faq", "text": f"faq {i} help"}})
        for i in range(6)
    ]
    _model, measured = fit_classifier(train_rows, eval_rows)
    assert isinstance(measured["macroF1"], float)
    assert isinstance(measured["gatePassed"], bool)


def test_default_outputs_live_in_gitignored_data_build() -> None:
    from ml.train.build_classifier import (
        DEFAULT_EVAL,
        DEFAULT_FIT_REPORT,
        DEFAULT_MODEL,
        DEFAULT_TRAIN,
    )

    for path in (DEFAULT_TRAIN, DEFAULT_EVAL, DEFAULT_MODEL, DEFAULT_FIT_REPORT):
        assert BUILD_DIR in path.parents
    # rule 4: weights must never be committed — data/build is gitignored.
    proc = subprocess.run(
        ["git", "check-ignore", str(DEFAULT_MODEL.relative_to(REPO_ROOT))],
        cwd=REPO_ROOT, capture_output=True, text=True,
    )
    assert proc.returncode == 0, "classifier model weights must be gitignored"
