"""Tier 2 training slice builder (v2 WP4).

Builds per-task Tier 2 training slices (``data/build/tier2-<task>.jsonl``)
plus ``data/build/tier2.report.json`` so a future GPU run can train the
adapter for Tier 2 tasks — which may then graduate through the measured
``readyTasks`` path (v2 D-036) once they beat both baselines.

Tier 2 jobs (``ai/router.ts``): ``semantic_reasoning``, ``rag_synthesis``,
``intent_mapping``, ``entity_gap_analysis``.

Gates — the same family as ``build_sft.py`` (no new governance):

- licence registry gate on the declared source (rule 3);
- per-job allowed sources (``TIER2_JOB_ALLOWED_SOURCES``);
- the synthetic ban — ``synthetic: true`` rows and the ``repo-synthetic``
  source require explicit human-review markers, else refused (D-026);
- golden-set content refused, golden hosts excluded;
- PII stripped from every message;
- duplicate content refused (sha256 fingerprint);
- deterministic host split via ``build_sft.assign_host_split``; a row without
  any URL is split by its content fingerprint (deterministic, documented).

Rows must already carry a Tier 2 task tag (``task`` or
``metadata.category``); untagged rows are counted and refused — the builder
never invents a mapping from prompt text to a task (no semantic fabrication).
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

from .build_sft import (
    _has_explicit_human_review,
    _load_input_rows,
    _meta_of,
    assign_host_split,
    extract_registrable_host,
    load_golden_hosts,
)
from .config import FIRST_PARTY_SOURCES
from .consent import ConsentError, is_consented, load_consents, property_id_of
from .dataset import DEFAULT_GOLDEN, _refuses_golden, golden_fingerprints
from .errors import DatasetError

__all__ = [
    "DEFAULT_REPORT",
    "TIER2_JOBS",
    "TIER2_JOB_ALLOWED_SOURCES",
    "build_tier2_slices",
    "main",
]

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_REPORT = REPO_ROOT / "data" / "build" / "tier2.report.json"

TIER2_JOBS: tuple[str, ...] = (
    "semantic_reasoning",
    "rag_synthesis",
    "intent_mapping",
    "entity_gap_analysis",
)

#: Licence-registry source ids each Tier 2 job may train from. First-party
#: sources need consent + tenantId (checked below); ``repo-synthetic`` still
#: needs explicit human review (D-026).
TIER2_JOB_ALLOWED_SOURCES: dict[str, frozenset] = {
    job: frozenset({
        "schemaorg",
        "google-search-central",
        "osm-hotels",
        "repo-synthetic",
        "vault",
        "patches",
        "triples",
    })
    for job in TIER2_JOBS
}

TIER2_JOB_SET = frozenset(TIER2_JOBS)


def build_tier2_slices(
    rows: Iterable[tuple[Mapping[str, Any], Optional[str]]],
    *,
    golden_path: Path = DEFAULT_GOLDEN,
    strip_pii_enabled: bool = True,
    consent_path: Optional[Path] = None,
    consents: Optional[Mapping[str, bool]] = None,
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, Any]]:
    """Filter, gate and split Tier 2 rows; returns ``({task: rows}, report)``."""
    from ml.registry import load_registry

    registry = load_registry()
    consent_state = dict(consents) if consents is not None else load_consents(consent_path)
    exact_golden, fragment_golden = golden_fingerprints(golden_path)
    golden_hosts, golden_domain_hashes = load_golden_hosts(golden_path)

    kept: dict[str, list[dict[str, Any]]] = {job: [] for job in TIER2_JOBS}
    refused_by_reason: Counter = Counter()
    by_job: dict[str, Counter] = {job: Counter() for job in TIER2_JOBS}
    by_source: dict[str, Counter] = {}
    by_split: Counter = Counter()
    seen_content: set = set()
    train_hosts: set = set()
    eval_hosts: set = set()
    pii_stripped = 0

    def _refuse(reason: str, source_id: str = "unknown") -> None:
        refused_by_reason[reason] += 1
        by_source.setdefault(source_id, Counter())["refused"] += 1

    for raw, default_source in rows:
        meta = _meta_of(raw)
        source = str(meta.get("source") or raw.get("source") or default_source or "").strip()
        task = str(raw.get("task") or meta.get("category") or "").strip()
        if not task:
            _refuse("missing_task", source or "unknown")
            continue
        if task not in TIER2_JOB_SET:
            _refuse("not_a_tier2_task", source or "unknown")
            continue
        if not source:
            _refuse("missing_source", "unknown")
            continue

        try:
            entry = registry.require(source)
        except Exception:
            _refuse("unknown_source", source)
            continue
        if not entry.trainable or source not in TIER2_JOB_ALLOWED_SOURCES[task]:
            _refuse("disallowed_source_for_job", source)
            continue

        synthetic_flag = raw.get("synthetic") if "synthetic" in raw else meta.get("synthetic")
        reviewed_explicit = _has_explicit_human_review(raw, meta)
        if synthetic_flag is True and not reviewed_explicit:
            _refuse("synthetic_unreviewed", source)
            continue
        if source == "repo-synthetic" and not reviewed_explicit:
            _refuse("repo_synthetic_unreviewed", source)
            continue

        if source in FIRST_PARTY_SOURCES:
            if raw.get("consent", meta.get("consent")) is not True:
                _refuse("missing_consent", source)
                continue
            if not str(raw.get("tenantId") or meta.get("tenantId") or "").strip():
                _refuse("missing_tenant", source)
                continue
            consent_property_id = property_id_of(raw, meta)
            if not consent_property_id or not is_consented(consent_property_id, consent_state):
                _refuse("property_consent_missing_or_revoked", source)
                continue

        messages = raw.get("messages")
        if not isinstance(messages, list) or not messages:
            _refuse("missing_messages", source)
            continue
        clean_messages: list[dict[str, str]] = []
        valid = True
        for message in messages:
            if not isinstance(message, Mapping) or str(message.get("role") or "") not in {"system", "user", "assistant"}:
                valid = False
                break
            clean_messages.append({"role": str(message["role"]), "content": str(message.get("content") or "")})
        if not valid or not any(m["role"] == "assistant" and m["content"].strip() for m in clean_messages):
            _refuse("invalid_messages", source)
            continue

        if any(_refuses_golden(m["content"], exact_golden, fragment_golden) for m in clean_messages):
            _refuse("golden_content", source)
            continue

        if strip_pii_enabled:
            before = json.dumps(clean_messages, sort_keys=True)
            clean_messages = strip_pii(clean_messages)
            if json.dumps(clean_messages, sort_keys=True) != before:
                pii_stripped += 1

        fingerprint = hashlib.sha256(
            json.dumps([m["content"] for m in clean_messages], sort_keys=True).encode("utf-8")
        ).hexdigest()
        if fingerprint in seen_content:
            _refuse("duplicate", source)
            continue
        seen_content.add(fingerprint)

        row_input = raw.get("input") if isinstance(raw.get("input"), Mapping) else {}
        url = str(raw.get("url") or row_input.get("url") or "").strip()
        host_key = extract_registrable_host(url)
        domain_hash = str(meta.get("domainHash") or raw.get("domainHash") or "").strip().lower()
        if host_key and host_key in golden_hosts:
            _refuse("golden_host", source)
            continue
        if domain_hash and domain_hash in golden_domain_hashes:
            _refuse("golden_host", source)
            continue
        split, h_hash = assign_host_split(host_key or f"content:{fingerprint}")
        if split == "train":
            train_hosts.add(h_hash)
        else:
            eval_hosts.add(h_hash)

        record_meta: dict[str, Any] = {
            "category": task,
            "task": task,
            "source": source,
            "licence": entry.licence,
            "synthetic": bool(synthetic_flag is True),
            "split": split,
            "hostHash": h_hash,
            "humanReviewed": reviewed_explicit,
        }
        if source in FIRST_PARTY_SOURCES:
            record_meta["consent"] = True
            record_meta["tenantId"] = str(raw.get("tenantId") or meta.get("tenantId") or "")
            if consent_property_id:
                record_meta["propertyId"] = consent_property_id

        kept[task].append({"messages": clean_messages, "meta": record_meta})
        by_job[task][split] += 1
        by_job[task]["total"] += 1
        by_split[split] += 1
        src_bucket = by_source.setdefault(source, Counter())
        src_bucket[split] += 1
        src_bucket["kept"] += 1

    overlap = train_hosts & eval_hosts
    if overlap:
        raise DatasetError(f"host overlap between train and eval slices: {sorted(overlap)[:5]}")

    kept_total = sum(c["total"] for c in by_job.values())
    report: dict[str, Any] = {
        "generatedAt": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "kind": "tier2-slices",
        "golden": str(golden_path),
        "goldenSha256": hashlib.sha256(golden_path.read_bytes()).hexdigest() if golden_path.is_file() else None,
        "totalRead": kept_total + sum(refused_by_reason.values()),
        "kept": kept_total,
        "refusedTotal": sum(refused_by_reason.values()),
        "refusedByReason": dict(refused_by_reason),
        "byJob": {job: dict(c) for job, c in by_job.items()},
        "bySource": {s: dict(c) for s, c in by_source.items()},
        "bySplit": dict(by_split),
        "piiStripped": pii_stripped,
        "consentedPropertyCount": sum(1 for granted in consent_state.values() if granted),
        "trainHostCount": len(train_hosts),
        "evalHostCount": len(eval_hosts),
        "hostOverlapCount": 0,
    }
    return kept, report


def main(argv: Optional[Sequence[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Build Tier 2 training slices (tier2-<task>.jsonl)")
    parser.add_argument(
        "--in",
        dest="inputs",
        action="append",
        default=None,
        metavar="PATH[=SOURCE_ID]",
        help="Input JSONL file (repeatable); rows must carry a Tier 2 task tag",
    )
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT)
    parser.add_argument("--out-dir", type=Path, default=REPO_ROOT / "data" / "build")
    parser.add_argument("--golden", type=Path, default=DEFAULT_GOLDEN)
    parser.add_argument(
        "--consent-file",
        type=Path,
        default=None,
        help="Override the per-property training-consent JSONL path",
    )
    parser.add_argument("--dry-run", action="store_true", help="Validate without writing files")
    args = parser.parse_args(list(argv) if argv is not None else None)

    try:
        items = _load_input_rows(args.inputs or [])
        kept, report = build_tier2_slices(
            items, golden_path=args.golden, consent_path=args.consent_file
        )
    except (DatasetError, ConsentError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    total_kept = sum(len(rows) for rows in kept.values())
    if not args.dry_run:
        args.out_dir.mkdir(parents=True, exist_ok=True)
        for task, rows in kept.items():
            out_path = args.out_dir / f"tier2-{task}.jsonl"
            payload = "\n".join(json.dumps(r, ensure_ascii=False, sort_keys=True) for r in rows)
            out_path.write_text((payload + "\n") if payload else "", encoding="utf-8")
            report.setdefault("outputs", {})[task] = str(out_path)
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
        print(f"wrote {total_kept} rows across {sum(1 for r in kept.values() if r)} slice(s) -> {args.out_dir}")
        print(f"report -> {args.report}")
    else:
        print(f"dry run: {total_kept} rows would be written -> {args.out_dir}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
