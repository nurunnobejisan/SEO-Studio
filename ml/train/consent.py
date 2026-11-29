"""Per-property training consent for build-time row filtering (v3 WP8).

The TypeScript operator API writes ``training-consent.jsonl`` into the writable
data directory. Python builders read the same file immediately before emitting
rows, so revoking a property removes its client-derived rows from every future
build. Missing, malformed or revoked records fail closed.
"""

from __future__ import annotations

import json
import os
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Optional

CONSENT_FILE = "training-consent.jsonl"


class ConsentError(ValueError):
    """Raised when the consent store cannot be trusted."""


def default_consent_path() -> Path:
    """Resolve the same data directory used by the TypeScript store."""
    configured = os.environ.get("SEO_STUDIO_DATA_DIR", "").strip()
    return Path(configured) / CONSENT_FILE if configured else Path("data") / CONSENT_FILE


def load_consents(path: Optional[Path] = None) -> dict[str, bool]:
    """Return the last explicit decision per property; empty means default false."""
    consent_path = path or default_consent_path()
    consents: dict[str, bool] = {}
    if not consent_path.is_file():
        return consents

    for line_no, line in enumerate(
        consent_path.read_text(encoding="utf-8").splitlines(), start=1
    ):
        if not line.strip():
            continue
        try:
            record: Any = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ConsentError(f"{consent_path}:{line_no}: invalid JSON: {exc}") from exc
        if not isinstance(record, Mapping):
            raise ConsentError(f"{consent_path}:{line_no}: expected an object")
        property_id = str(record.get("propertyId") or "").strip()
        value = record.get("trainingConsent")
        if not property_id or not isinstance(value, bool):
            raise ConsentError(f"{consent_path}:{line_no}: invalid consent record")
        # Later records supersede earlier grants, so revocation wins.
        consents[property_id] = value
    return consents


def is_consented(property_id: Any, consents: Mapping[str, bool]) -> bool:
    """True only for an explicit current grant for this exact property id."""
    normalized = str(property_id or "").strip()
    return bool(normalized) and consents.get(normalized) is True


def property_id_of(
    row: Mapping[str, Any], meta: Optional[Mapping[str, Any]] = None
) -> str:
    """Read the property id attached by the reviewed-row exporter."""
    effective_meta = meta
    if effective_meta is None:
        nested = row.get("metadata") or row.get("meta")
        effective_meta = nested if isinstance(nested, Mapping) else {}
    return str(row.get("propertyId") or effective_meta.get("propertyId") or "").strip()
