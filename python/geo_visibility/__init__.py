"""Bangla AI Visibility — measurement of brand presence in AI answers."""

from __future__ import annotations

from .mentions import MentionResult, detect_mentions
from .metrics import aggregate
from .normalize import normalize_alias, normalize_text
from .providers import Answer, Provider
from .runner import RunResult, run_visibility

__all__ = [
    "normalize_text",
    "normalize_alias",
    "Provider",
    "Answer",
    "detect_mentions",
    "MentionResult",
    "run_visibility",
    "RunResult",
    "aggregate",
]
