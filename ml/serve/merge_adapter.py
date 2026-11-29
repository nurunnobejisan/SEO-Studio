"""Merge a trained LoRA adapter into its base model (v2 WP7 follow-up, D-046).

Operator-only, local-files-only. The script never downloads weights, never
reads client data, and never writes into a tracked directory: output must be
outside the repo or under its gitignored ``data/`` tree. Weights are artifacts,
not source — ``ml.serve.register`` is still the only promotion path.

    python3 -m ml.serve.merge_adapter \\
        --base /models/qwen3-8b \\
        --adapter data/build/lora-run-1 \\
        --out data/build/merged-run-1 \\
        --quantize 4bit --dry-run

Heavy dependencies are imported only when actually merging, so CI (which has
no torch/peft) can still test validation and the dry-run plan.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_OUT = REPO_ROOT / "data" / "build" / "merged-adapter"
QUANTIZE_CHOICES = ("none", "4bit", "8bit")

__all__ = [
    "merge",
    "main",
    "validate_merge_request",
]


def validate_merge_request(
    *,
    base: str,
    adapter: str,
    out: str,
    quantize: str,
) -> dict[str, Any]:
    """Validate paths and return a JSON-safe plan; no imports of heavy deps."""
    if quantize not in QUANTIZE_CHOICES:
        raise ValueError(f"quantize must be one of {', '.join(QUANTIZE_CHOICES)}")

    base_path = Path(base).expanduser()
    adapter_path = Path(adapter).expanduser()
    out_path = Path(out).expanduser()

    if not base_path.is_dir():
        raise ValueError(f"base model directory does not exist: {base_path}")
    if not adapter_path.is_dir():
        raise ValueError(f"adapter directory does not exist: {adapter_path}")
    if not (adapter_path / "adapter_config.json").is_file():
        raise ValueError(f"adapter has no adapter_config.json: {adapter_path}")
    if out_path.exists():
        raise ValueError(f"output directory already exists: {out_path} (choose a new run id)")

    resolved_out = out_path.resolve()
    try:
        relative = resolved_out.relative_to(REPO_ROOT.resolve())
    except ValueError:
        relative = None  # outside the repo: operator-managed artifact store
    if relative is not None and relative.parts[0] != "data":
        raise ValueError(
            f"refusing to write weights to tracked path {out_path}; "
            "use data/... or a path outside the repository"
        )

    return {
        "base": str(base_path),
        "adapter": str(adapter_path),
        "out": str(out_path),
        "quantize": quantize,
        "localFilesOnly": True,
        "promotion": "ml.serve.register only",
    }


def merge(plan: dict[str, Any]) -> dict[str, Any]:
    """Actually merge; heavy deps are imported here, never at module import."""
    import torch  # noqa: PLC0415 - operator machine only
    from peft import PeftModel  # noqa: PLC0415
    from transformers import AutoModelForCausalLM, AutoTokenizer  # noqa: PLC0415

    quantization_config = None
    if plan["quantize"] != "none":
        from transformers import BitsAndBytesConfig  # noqa: PLC0415

        quantization_config = BitsAndBytesConfig(
            load_in_4bit=plan["quantize"] == "4bit",
            load_in_8bit=plan["quantize"] == "8bit",
            bnb_4bit_quant_type="nf4",
        )

    base = AutoModelForCausalLM.from_pretrained(
        plan["base"],
        quantization_config=quantization_config,
        local_files_only=True,
        torch_dtype=torch.float16,
    )
    tokenizer = AutoTokenizer.from_pretrained(plan["base"], local_files_only=True)
    adapted = PeftModel.from_pretrained(base, plan["adapter"], local_files_only=True)
    merged = adapted.merge_and_unload()

    out = Path(plan["out"])
    out.mkdir(parents=True, exist_ok=False)
    merged.save_pretrained(out, safe_serialization=True)
    tokenizer.save_pretrained(out)
    (out / "merge-plan.json").write_text(json.dumps(plan, indent=2), encoding="utf-8")
    return plan


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python3 -m ml.serve.merge_adapter",
        description="Merge a LoRA adapter locally; weights stay out of git",
    )
    parser.add_argument("--base", required=True, help="local base model directory")
    parser.add_argument("--adapter", required=True, help="local LoRA adapter directory")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="output directory (data/... or outside repo)")
    parser.add_argument("--quantize", choices=QUANTIZE_CHOICES, default="none")
    parser.add_argument("--dry-run", action="store_true", help="validate only; no weights written")
    args = parser.parse_args(argv)

    try:
        plan = validate_merge_request(
            base=args.base,
            adapter=args.adapter,
            out=args.out,
            quantize=args.quantize,
        )
    except ValueError as exc:
        sys.stderr.write(f"merge request refused: {exc}\n")
        return 2

    if args.dry_run:
        sys.stdout.write(json.dumps(plan, indent=2) + "\n")
        return 0

    try:
        merge(plan)
    except ImportError as exc:
        sys.stderr.write(f"missing serving deps (install ml/requirements-serve.txt): {exc}\n")
        return 3
    sys.stdout.write(f"merged adapter written to {plan['out']}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
