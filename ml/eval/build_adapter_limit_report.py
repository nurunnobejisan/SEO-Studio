"""Build the WS3 adapter-limit evidence report from real ``run_eval.py`` reports.

Nothing is invented here. A missing report, manifest or latency/cost file is
rendered as ``not measured``; a check with no evaluated inputs is never counted
as a pass. The committed report is generated from
``ml/eval/adapter_limit_inputs.json`` and verified with ``--check``.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

DEFAULT_CONFIG_PATH = REPO_ROOT / "ml" / "eval" / "adapter_limit_inputs.json"
DEFAULT_REPORT_PATH = REPO_ROOT / "docs" / "ml" / "ADAPTER_LIMIT_REPORT.md"

VARIANTS = ("deterministic", "v1_adapter", "frontier")
VARIANT_LABELS = {
    "deterministic": "deterministic",
    "v1_adapter": "v1 adapter",
    "frontier": "frontier",
}
TASKS = ("schema_generation", "metadata_generation")
PRIMARY_CHECK = {
    "schema_generation": "jsonld_valid",
    "metadata_generation": "title_budget",
}
HARD_CHECKS = {
    "schema_generation": ("grounding", "invented_metrics"),
    "metadata_generation": ("grounding", "invented_metrics"),
}
Z_95 = 1.959963984540054


class ReportError(ValueError):
    """Raised when an input cannot support a truthful evidence row."""


def sha256_file(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _resolve(repo_relative: str) -> Path:
    path = Path(repo_relative)
    return path if path.is_absolute() else REPO_ROOT / path


def _read_json(path: Path) -> Dict[str, Any]:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ReportError(f"cannot read JSON {path}: {exc}") from exc
    if not isinstance(value, dict):
        raise ReportError(f"{path} must contain a JSON object")
    return value


def _load_jsonl(path: Path) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    for line_number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            row = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ReportError(f"{path}:{line_number}: invalid JSON: {exc}") from exc
        if not isinstance(row, dict):
            raise ReportError(f"{path}:{line_number}: row must be an object")
        rows.append(row)
    return rows


def load_config(path: Path) -> Dict[str, Any]:
    config = _read_json(path)
    golden = config.get("golden")
    if not isinstance(golden, str) or not golden:
        raise ReportError("config.golden must be a repo-relative path")
    minimum = config.get("minCasesPerTask")
    if not isinstance(minimum, int) or minimum < 1:
        raise ReportError("config.minCasesPerTask must be >= 1")
    for key in ("runs", "manifests", "latencyCost"):
        section = config.get(key)
        if not isinstance(section, dict):
            raise ReportError(f"config.{key} must be an object")
        for variant in VARIANTS:
            value = section.get(variant)
            if value is not None and (not isinstance(value, str) or not value):
                raise ReportError(f"config.{key}.{variant} must be a path or null")
    return config


def task_by_case(golden_path: Path) -> Dict[str, str]:
    mapping: Dict[str, str] = {}
    for row in _load_jsonl(golden_path):
        case_id = str(row.get("id") or "")
        task = str(row.get("task") or "")
        if not case_id:
            raise ReportError(f"{golden_path}: a case has no id")
        if case_id in mapping:
            raise ReportError(f"{golden_path}: duplicate case id {case_id}")
        mapping[case_id] = task
    return mapping


def wilson_interval(passes: int, total: int) -> Tuple[float, float]:
    """Two-sided 95% Wilson score interval for a binomial pass rate."""
    if total < 1 or passes < 0 or passes > total:
        raise ReportError("Wilson interval requires 0 <= passes <= total and total >= 1")
    p = passes / total
    z2 = Z_95 * Z_95
    denominator = 1 + z2 / total
    centre = (p + z2 / (2 * total)) / denominator
    margin = (Z_95 * math.sqrt((p * (1 - p) + z2 / (4 * total)) / total)) / denominator
    return max(0.0, centre - margin), min(1.0, centre + margin)


def _outputs_meta(report: Mapping[str, Any], field: str) -> Optional[str]:
    meta = report.get("outputsMeta")
    if not isinstance(meta, dict):
        return None
    values = meta.get(field)
    if not isinstance(values, list) or len(values) != 1:
        return None
    value = values[0]
    return str(value) if value is not None else None


def _model_identity(manifest_path: Optional[str]) -> Tuple[str, Optional[str]]:
    if not manifest_path:
        return "not measured", None
    path = _resolve(manifest_path)
    manifest = _read_json(path)
    base = manifest.get("baseModel")
    if isinstance(base, dict):
        model_id = str(base.get("id") or manifest.get("runId") or path.name)
        licence = base.get("licence")
    else:
        model_id = str(base or manifest.get("runId") or path.name)
        licence = manifest.get("licence")
    licence_text = str(licence) if licence else "not measured"
    return f"{model_id} / {licence_text}", sha256_file(path)


def _latency_cost(
    latency_path: Optional[str],
) -> Tuple[str, Optional[str]]:
    if not latency_path:
        return "not measured", None
    path = _resolve(latency_path)
    data = _read_json(path)
    required = ("p50Ms", "p95Ms", "costPerRequestUsd", "source")
    missing = [field for field in required if field not in data]
    if missing:
        raise ReportError(f"{path}: missing latency/cost fields: {', '.join(missing)}")
    text = (
        f"p50 {data['p50Ms']} ms · p95 {data['p95Ms']} ms · "
        f"${data['costPerRequestUsd']} / request ({data['source']})"
    )
    return text, sha256_file(path)


def _measure_variant(
    report_path: Optional[str],
    golden_hash: str,
    cases: Mapping[str, str],
    task: str,
) -> Dict[str, Any]:
    if not report_path:
        return {"status": "not measured", "passes": 0, "total": 0}
    path = _resolve(report_path)
    report = _read_json(path)
    if report.get("goldenSha256") != golden_hash:
        raise ReportError(
            f"{path}: goldenSha256 {report.get('goldenSha256')} does not match configured golden {golden_hash}"
        )
    check = PRIMARY_CHECK[task]
    passes = 0
    total = 0
    hard_failures = 0
    results = report.get("results")
    if not isinstance(results, list):
        raise ReportError(f"{path}: results must be a list")
    for result in results:
        if not isinstance(result, dict):
            raise ReportError(f"{path}: every result must be an object")
        case_id = str(result.get("caseId") or "")
        if cases.get(case_id) != task:
            continue
        result_check = result.get("check")
        status = result.get("status")
        if result_check == check and status in {"pass", "fail"}:
            total += 1
            if status == "pass":
                passes += 1
        elif result_check in HARD_CHECKS[task] and status == "fail":
            hard_failures += 1
    if total == 0:
        return {
            "status": "not measured",
            "passes": 0,
            "total": 0,
            "hardFailures": hard_failures,
            "templateVersion": _outputs_meta(report, "templateVersion") or "not measured",
            "reportHash": sha256_file(path),
        }
    low, high = wilson_interval(passes, total)
    return {
        "status": "measured",
        "passes": passes,
        "total": total,
        "score": passes / total,
        "ciLow": low,
        "ciHigh": high,
        "hardFailures": hard_failures,
        "templateVersion": _outputs_meta(report, "templateVersion") or "not measured",
        "reportHash": sha256_file(path),
    }


def _fmt_score(metrics: Mapping[str, Any]) -> str:
    if metrics["status"] != "measured":
        return "not measured"
    return f"{metrics['passes']}/{metrics['total']} ({metrics['score']:.1%})"


def _fmt_ci(metrics: Mapping[str, Any]) -> str:
    if metrics["status"] != "measured":
        return "—"
    return f"[{metrics['ciLow']:.1%}, {metrics['ciHigh']:.1%}]"


def build_report(config_path: Path = DEFAULT_CONFIG_PATH) -> str:
    config = load_config(config_path)
    golden_path = _resolve(config["golden"])
    if not golden_path.is_file():
        raise ReportError(f"golden file not found: {golden_path}")
    golden_hash = sha256_file(golden_path)
    cases = task_by_case(golden_path)
    task_counts = {task: sum(1 for value in cases.values() if value == task) for task in TASKS}

    rows: Dict[Tuple[str, str], Dict[str, Any]] = {}
    for task in TASKS:
        for variant in VARIANTS:
            rows[(task, variant)] = _measure_variant(
                config["runs"].get(variant), golden_hash, cases, task
            )

    identities = {
        variant: _model_identity(config["manifests"].get(variant)) for variant in VARIANTS
    }
    costs = {
        variant: _latency_cost(config["latencyCost"].get(variant)) for variant in VARIANTS
    }
    git_shas = {
        variant: (_read_json(_resolve(config["manifests"][variant])).get("gitSha", "not measured")
                  if config["manifests"].get(variant) else "not measured")
        for variant in VARIANTS
    }

    missing_runs = any(not config["runs"].get(variant) for variant in VARIANTS)
    insufficient = any(
        task_counts[task] < config["minCasesPerTask"] for task in TASKS
    )
    unmeasured = any(
        rows[(task, variant)]["status"] != "measured" for task in TASKS for variant in VARIANTS
    )
    no_identity = any(identities[variant][0] == "not measured" for variant in VARIANTS)
    no_template = any(
        rows[(task, variant)].get("templateVersion", "not measured") == "not measured"
        for task in TASKS
        for variant in VARIANTS
    )
    no_cost = any(costs[variant][0] == "not measured" for variant in VARIANTS)
    decisive = False
    if not (missing_runs or insufficient or unmeasured or no_identity or no_template or no_cost):
        decisive = True
        for task in TASKS:
            adapter = rows[(task, "v1_adapter")]
            frontier = rows[(task, "frontier")]
            if adapter["score"] >= frontier["score"]:
                decisive = False
            if adapter["ciHigh"] >= frontier["ciLow"]:
                decisive = False
            if adapter["hardFailures"] or frontier["hardFailures"]:
                decisive = False

    if missing_runs or insufficient or unmeasured:
        status = "STOP — no measured evidence justifies a model change"
    elif no_identity or no_template or no_cost:
        status = "STOP — provenance, template version or latency/cost is not measured"
    elif not decisive:
        status = "STOP — the v1 adapter is not demonstrably the bottleneck"
    else:
        status = "REVIEW — evidence clears the conservative gate; operator sign-off still required"

    lines: List[str] = [
        "# Adapter limit report (generated)",
        "",
        "> Do not hand-edit. Regenerate with `python3 ml/eval/build_adapter_limit_report.py`",
        "> and verify with `python3 ml/eval/build_adapter_limit_report.py --check`.",
        "",
        f"**Decision:** {status}",
        "",
        "A check with no evaluated inputs is `not measured`; `skipped`/`pending` are never",
        "counted as passes. Scores use the task's primary check (`jsonld_valid` for schema,",
        "`title_budget` for metadata); 95% CIs are Wilson score intervals over pass/fail",
        "checks. Promotion stays blocked unless every variant is measured with a matching",
        "golden hash, v1 adapter is worse than frontier with non-overlapping CIs, both have",
        "zero hard-check failures, and latency/cost plus model licence provenance are real.",
        "",
        f"- Config: `ml/eval/adapter_limit_inputs.json` (sha256 `{sha256_file(config_path)}`)",
        f"- Golden: `{config['golden']}` (sha256 `{golden_hash}`, {sum(task_counts.values())} cases)",
        f"- Task counts: schema {task_counts['schema_generation']}, metadata {task_counts['metadata_generation']} (minimum {config['minCasesPerTask']}/task)",
        "",
        "## Per-task evidence",
        "",
        "| Task | Variant | n | Score | 95% CI | Template version | Golden sha256 | Model / licence | Git SHA | Report sha256 |",
        "|---|---|---:|---|---|---|---|---|---|",
    ]
    for task in TASKS:
        for variant in VARIANTS:
            metrics = rows[(task, variant)]
            lines.append(
                f"| `{task}` | {VARIANT_LABELS[variant]} | {metrics['total'] or '—'} | "
                f"{_fmt_score(metrics)} | {_fmt_ci(metrics)} | {metrics.get('templateVersion', 'not measured')} | "
                f"`{golden_hash[:16]}…` | {identities[variant][0]} | {git_shas[variant]} | "
                f"{metrics.get('reportHash', 'not measured')} |"
            )

    lines.extend(
        [
            "",
            "## Latency and cost (measured only)",
            "",
            "| Variant | Latency / cost | Source sha256 |",
            "|---|---|---|",
        ]
    )
    for variant in VARIANTS:
        text, digest = costs[variant]
        lines.append(f"| {VARIANT_LABELS[variant]} | {text} | {digest or '—'} |")

    lines.extend(
        [
            "",
            "## Hard-check failures",
            "",
            "| Task | Variant | grounding / invented_metrics failures |",
            "|---|---|---:|",
        ]
    )
    for task in TASKS:
        for variant in VARIANTS:
            metrics = rows[(task, variant)]
            value = metrics.get("hardFailures", "not measured")
            lines.append(f"| `{task}` | {VARIANT_LABELS[variant]} | {value} |")

    lines.extend(
        [
            "",
            "## How to turn it on",
            "",
            "1. Promote Golden v2 (`npm run ml:golden-v2:strict`) so the golden file has real",
            "   reviewed cases.",
            "2. Produce three `run_eval.py` reports from the exact same golden file: deterministic,",
            "   v1 adapter and frontier. Put their repo-relative paths in `config.runs`.",
            "3. Add a model/licence manifest per variant in `config.manifests` (with `gitSha`),",
            "   and real latency/cost JSON files in `config.latencyCost`.",
            "4. Regenerate this report and commit it only when the decision is `REVIEW`.",
            "   Until then WS3 stops before Experiment A/B; no model or serving change is allowed.",
            "",
        ]
    )
    return "\n".join(lines)


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Build the WS3 adapter-limit evidence report")
    parser.add_argument("--config", type=Path, default=DEFAULT_CONFIG_PATH)
    parser.add_argument("--out", type=Path, default=DEFAULT_REPORT_PATH)
    parser.add_argument("--check", action="store_true", help="verify the committed report is current")
    args = parser.parse_args(list(argv) if argv is not None else None)

    try:
        content = build_report(args.config)
    except ReportError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    if args.check:
        if not args.out.is_file() or args.out.read_text(encoding="utf-8") != content:
            print(
                f"error: {args.out} is stale or missing — run `python3 ml/eval/build_adapter_limit_report.py`",
                file=sys.stderr,
            )
            return 1
        print(f"Adapter limit report is current ({args.out}).")
        return 0

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(content, encoding="utf-8")
    print(f"Wrote {args.out}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
