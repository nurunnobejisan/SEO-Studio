"""WS3 PR 3b — adapter-limit evidence report must never invent measurements."""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path
from typing import Any, Dict

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ml.eval import build_adapter_limit_report as report_builder  # noqa: E402


def _write_json(path: Path, value: Dict[str, Any]) -> Path:
    path.write_text(json.dumps(value, indent=2, sort_keys=True), encoding="utf-8")
    return path


def test_committed_report_is_current_and_stopped() -> None:
    generated = report_builder.build_report(report_builder.DEFAULT_CONFIG_PATH)
    committed = report_builder.DEFAULT_REPORT_PATH.read_text(encoding="utf-8")
    assert generated == committed
    assert "STOP — no measured evidence justifies a model change" in committed
    assert "not measured" in committed
    assert "0/75" not in committed


def test_wilson_interval_brackets_the_observed_rate() -> None:
    for passes, total in ((0, 10), (1, 10), (5, 10), (10, 10)):
        low, high = report_builder.wilson_interval(passes, total)
        assert 0.0 <= low <= passes / total + 1e-9
        assert passes / total <= high + 1e-9
        assert high <= 1.0


def test_measured_rows_use_only_pass_fail_results(tmp_path: Path) -> None:
    golden = tmp_path / "golden.jsonl"
    cases = []
    for case_id, task in (
        ("schema-1", "schema_generation"),
        ("schema-2", "schema_generation"),
        ("meta-1", "metadata_generation"),
        ("meta-2", "metadata_generation"),
    ):
        cases.append({"id": case_id, "task": task, "checks": [], "input": {}, "output": {}})
    golden.write_text("\n".join(json.dumps(row) for row in cases) + "\n", encoding="utf-8")
    golden_hash = hashlib.sha256(golden.read_bytes()).hexdigest()

    eval_report = tmp_path / "eval-report.json"
    _write_json(
        eval_report,
        {
            "golden": str(golden),
            "goldenSha256": golden_hash,
            "outputsMeta": {"templateVersion": ["v7"]},
            "results": [
                {"caseId": "schema-1", "check": "jsonld_valid", "status": "pass"},
                {"caseId": "schema-2", "check": "jsonld_valid", "status": "fail"},
                {"caseId": "schema-1", "check": "grounding", "status": "skipped"},
                {"caseId": "meta-1", "check": "title_budget", "status": "pass"},
                {"caseId": "meta-2", "check": "title_budget", "status": "fail"},
            ],
            "summary": {"pass": 2, "fail": 2, "skipped": 1},
            "failures": [],
        },
    )
    manifest = _write_json(
        tmp_path / "manifest.json",
        {
            "runId": "test-run",
            "gitSha": "abc123",
            "baseModel": {"id": "test/model", "licence": "Apache-2.0"},
        },
    )
    latency = _write_json(
        tmp_path / "latency.json",
        {
            "p50Ms": 120,
            "p95Ms": 300,
            "costPerRequestUsd": 0.001,
            "source": "operator harness",
        },
    )
    config = _write_json(
        tmp_path / "config.json",
        {
            "golden": str(golden),
            "minCasesPerTask": 2,
            "runs": {variant: str(eval_report) for variant in report_builder.VARIANTS},
            "manifests": {variant: str(manifest) for variant in report_builder.VARIANTS},
            "latencyCost": {variant: str(latency) for variant in report_builder.VARIANTS},
        },
    )

    content = report_builder.build_report(config)
    assert "| `schema_generation` | deterministic | 2 | 1/2 (50.0%) |" in content
    assert "| `metadata_generation` | frontier | 2 | 1/2 (50.0%) |" in content
    assert "test/model / Apache-2.0" in content
    assert "p50 120 ms" in content
    assert "STOP — the v1 adapter is not demonstrably the bottleneck" in content


def test_missing_or_mismatched_report_fails_closed(tmp_path: Path) -> None:
    golden = tmp_path / "golden.jsonl"
    golden.write_text(
        json.dumps({"id": "schema-1", "task": "schema_generation", "checks": [], "input": {}, "output": {}})
        + "\n",
        encoding="utf-8",
    )
    base = {
        "golden": str(golden),
        "minCasesPerTask": 1,
        "runs": dict.fromkeys(report_builder.VARIANTS),
        "manifests": dict.fromkeys(report_builder.VARIANTS),
        "latencyCost": dict.fromkeys(report_builder.VARIANTS),
    }

    missing = dict(base)
    missing["runs"] = dict(base["runs"])
    missing["runs"]["frontier"] = str(tmp_path / "missing-report.json")
    missing_config = _write_json(tmp_path / "missing-config.json", missing)
    with pytest.raises(report_builder.ReportError, match="cannot read JSON"):
        report_builder.build_report(missing_config)

    bad_report = _write_json(tmp_path / "bad-report.json", {"goldenSha256": "wrong", "results": []})
    mismatched = dict(base)
    mismatched["runs"] = dict(base["runs"])
    mismatched["runs"]["frontier"] = str(bad_report)
    mismatched_config = _write_json(tmp_path / "mismatched-config.json", mismatched)
    with pytest.raises(report_builder.ReportError, match="does not match configured golden"):
        report_builder.build_report(mismatched_config)
