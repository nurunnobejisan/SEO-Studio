#!/usr/bin/env python3
"""Tests for the CI orphan-module allow-list (D-049)."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

_SPEC = importlib.util.spec_from_file_location(
    "find_orphans", REPO_ROOT / "scripts" / "find-orphans.py"
)
assert _SPEC is not None and _SPEC.loader is not None
find_orphans: ModuleType = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(find_orphans)


def test_dormant_classifier_port_is_allowlisted() -> None:
    path = REPO_ROOT / "src" / "core" / "ai" / "page-classifier.ts"
    assert path.is_file()
    assert find_orphans.allowlisted(path) is True


def test_allowlist_stays_narrow() -> None:
    # Use a file present on every branch of the stack — WP6's metrics-summary
    # does not exist yet on the earliest branch that carries this test.
    active = REPO_ROOT / "src" / "core" / "claude.ts"
    assert active.is_file()
    assert find_orphans.allowlisted(active) is False


def test_no_product_module_imports_the_dormant_classifier() -> None:
    for path in find_orphans.collect_product_files():
        if path.name == "page-classifier.ts":
            continue
        for specifier in find_orphans.extract_specifiers(path):
            assert "page-classifier" not in specifier, f"{path} wired the dormant classifier in"


def test_orphan_gate_passes_with_the_documented_allowlist() -> None:
    assert find_orphans.main() == 0
