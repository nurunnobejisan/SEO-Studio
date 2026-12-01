"""Provider protocol and self-hosted/recorded adapters for AI visibility queries."""

from __future__ import annotations

import json
import os
import urllib.request
from dataclasses import dataclass, field
from typing import Protocol


@dataclass
class Answer:
    text: str
    citations: list[str] = field(default_factory=list)  # domains/urls cited
    raw: dict = field(default_factory=dict)


class Provider(Protocol):
    name: str

    def query(self, prompt: str) -> Answer: ...


class RecordedProvider:
    """Provider that returns canned answers from a fixture dict.

    Fixture shape: { "<prompt>": { "text": ..., "citations": [...] } }
    Falls back to a default answer when a key is missing.
    """

    def __init__(self, name: str, fixture: dict, default_text: str = "") -> None:
        self.name = name
        self.fixture = fixture
        self.default_text = default_text

    def query(self, prompt: str) -> Answer:
        entry = self.fixture.get(prompt)
        if entry is None:
            return Answer(text=self.default_text, citations=[], raw={"prompt": prompt})
        return Answer(
            text=entry.get("text", ""),
            citations=entry.get("citations", []),
            raw={"prompt": prompt},
        )


class SelfHostedProvider:
    """Self-hosted OpenAI-compatible inference adapter (fail-closed without URL).

    Reads ``CUSTOM_MODEL_URL`` (and optional ``CUSTOM_MODEL_TOKEN`` /
    ``CUSTOM_MODEL_NAME``) per request to comply with SEO Studio's 100%
    self-hosted egress contract.
    """

    def __init__(self, model: str | None = None, base_url: str | None = None) -> None:
        self.name = "self_hosted"
        self.model = model or os.environ.get("CUSTOM_MODEL_NAME", "seo-studio-local")
        self.base_url = (base_url or os.environ.get("CUSTOM_MODEL_URL", "")).strip()

    def query(self, prompt: str) -> Answer:
        if not self.base_url:
            raise RuntimeError("CUSTOM_MODEL_URL not set; self-hosted AI egress is fail-closed")

        endpoint = self.base_url.rstrip("/")
        if not endpoint.endswith("/chat/completions"):
            endpoint = f"{endpoint}/v1/chat/completions"

        headers = {"Content-Type": "application/json"}
        token = os.environ.get("CUSTOM_MODEL_TOKEN", "").strip()
        if token:
            headers["Authorization"] = f"Bearer {token}"

        payload = json.dumps(
            {
                "model": self.model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.0,
            }
        ).encode("utf-8")

        req = urllib.request.Request(endpoint, data=payload, headers=headers, method="POST")
        with urllib.request.urlopen(req, timeout=60) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        text = ""
        try:
            text = str(data["choices"][0]["message"]["content"] or "")
        except (KeyError, IndexError, TypeError):
            text = ""
        citations = [str(c) for c in data.get("citations", []) if c]
        return Answer(text=text, citations=citations, raw={"model": self.model})
