#!/usr/bin/env python3
"""Validation tests for the local-only LoRA merge script (D-046)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from ml.serve.merge_adapter import main, validate_merge_request  # noqa: E402


@pytest.fixture()
def local_model(tmp_path: Path) -> tuple[Path, Path]:
    base = tmp_path / "base"
    adapter = tmp_path / "adapter"
    base.mkdir()
    adapter.mkdir()
    (adapter / "adapter_config.json").write_text("{}", encoding="utf-8")
    return base, adapter


def test_dry_run_validates_without_heavy_deps(local_model: tuple[Path, Path], tmp_path: Path, capsys) -> None:
    base, adapter = local_model
    out = tmp_path / "merged"
    assert main([
        "--base", str(base),
        "--adapter", str(adapter),
        "--out", str(out),
        "--quantize", "4bit",
        "--dry-run",
    ]) == 0
    plan = json.loads(capsys.readouterr().out)
    assert plan["quantize"] == "4bit"
    assert plan["localFilesOnly"] is True
    assert plan["promotion"] == "ml.serve.register only"
    assert not out.exists(), "dry run must not write artifacts"


def test_refuses_to_write_weights_into_a_tracked_path(local_model: tuple[Path, Path]) -> None:
    base, adapter = local_model
    with pytest.raises(ValueError, match="tracked path"):
        validate_merge_request(
            base=str(base),
            adapter=str(adapter),
            out=str(REPO_ROOT / "src" / "merged-weights"),
            quantize="none",
        )


def test_refuses_existing_output_and_unknown_quantization(local_model: tuple[Path, Path], tmp_path: Path) -> None:
    base, adapter = local_model
    out = tmp_path / "merged"
    out.mkdir()
    with pytest.raises(ValueError, match="already exists"):
        validate_merge_request(
            base=str(base), adapter=str(adapter), out=str(out), quantize="none"
        )
    with pytest.raises(ValueError, match="quantize must be one of"):
        validate_merge_request(
            base=str(base),
            adapter=str(adapter),
            out=str(tmp_path / "other"),
            quantize="16bit",
        )


def test_cli_reports_invalid_request(local_model: tuple[Path, Path], tmp_path: Path, capsys) -> None:
    base, adapter = local_model
    with pytest.raises(SystemExit) as exc:
        main([
            "--base", str(base),
            "--adapter", str(adapter),
            "--out", str(tmp_path / "merged"),
            "--quantize", "bogus",
        ])
    assert exc.value.code == 2
    assert "invalid choice" in capsys.readouterr().err
