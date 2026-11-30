"""Self-hosted embeddings server for SEO Studio (stdlib-compatible).

Exposes only two routes:

- ``GET /health``  -> ``{"ok": true, "model": ..., "dimensions": ...}``
- ``POST /embed``  -> ``{"input": [text, ...]}`` ->
                      ``{"data": [{"embedding": [float, ...]}, ...],
                         "model": ..., "dimensions": ...}``

The endpoint is intended to be set as ``EMBEDDINGS_ENDPOINT`` in the app and
must be an operator-owned service; hosted embedding APIs are rejected by the
TypeScript client. It makes no outbound requests of its own.

By default it uses a deterministic blake2b hashing embedder (no dependencies,
identical across processes) so it works in air-gapped/CI environments. If
``EMBED_MODEL`` is set and ``sentence-transformers`` is installed, that model
is used instead; the response always reports the active model/dimensions.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import secrets
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional

DEFAULT_DIMENSIONS = 256
MAX_BODY_BYTES = 8_000_000
MAX_INPUTS = 256
MAX_TEXT_CHARS = 20_000
TOKEN_RE = re.compile(r"[a-z0-9]+", re.IGNORECASE)


class EmbedError(Exception):
    """Invalid request or unavailable local model."""


class HashingEmbedder:
    """Deterministic, dependency-free embedder (blake2b, no PYTHONHASHSEED drift)."""

    def __init__(self, dimensions: int) -> None:
        self.dimensions = max(8, dimensions)
        self.model = "hashing-blake2b"

    def embed(self, texts: List[str]) -> List[List[float]]:
        vectors: List[List[float]] = []
        for text in texts:
            vector = [0.0] * self.dimensions
            tokens = TOKEN_RE.findall(text.lower())[:4096]
            for token in tokens:
                self._accumulate(vector, token, 1.0)
                for previous, current in zip(tokens, tokens[1:]):
                    if current == token:
                        self._accumulate(vector, f"{previous} {current}", 0.5)
            vectors.append(vector)
        return vectors

    def _accumulate(self, vector: List[float], token: str, weight: float) -> None:
        digest = hashlib.blake2b(token.encode("utf-8"), digest_size=16).digest()
        index = int.from_bytes(digest[:4], "big") % self.dimensions
        sign = 1.0 if digest[4] & 1 else -1.0
        vector[index] += sign * weight


class SentenceTransformerEmbedder:
    """Optional local model; never downloads from a hosted API at request time."""

    def __init__(self, model_name: str, dimensions: int) -> None:
        try:
            from sentence_transformers import SentenceTransformer  # type: ignore
        except ImportError as exc:  # pragma: no cover - depends on deployment
            raise EmbedError(
                "EMBED_MODEL is set but sentence-transformers is not installed"
            ) from exc
        self.model = model_name
        self._encoder = SentenceTransformer(model_name)
        self.dimensions = int(
            getattr(self._encoder, "get_sentence_embedding_dimension", lambda: dimensions)()
            or dimensions
        )

    def embed(self, texts: List[str]) -> List[List[float]]:
        vectors = self._encoder.encode(texts, convert_to_numpy=True, normalize_embeddings=True)
        return [[float(value) for value in vector] for vector in vectors]


def build_embedder() -> Any:
    dimensions = int(os.environ.get("EMBED_DIMENSIONS", str(DEFAULT_DIMENSIONS)))
    model_name = os.environ.get("EMBED_MODEL", "").strip()
    if model_name:
        return SentenceTransformerEmbedder(model_name, dimensions)
    return HashingEmbedder(dimensions)


class EmbedHandler(BaseHTTPRequestHandler):
    server_version = "SEOSstudioEmbed/1.0"
    embedder: Any = None
    api_key: Optional[str] = None

    def log_message(self, fmt: str, *args: Any) -> None:
        # Do not log request bodies (they contain client text).
        super().log_message(fmt, *args)

    def _send_json(self, status: int, payload: Dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        if not self.api_key:
            return True
        header = self.headers.get("Authorization", "")
        expected = f"Bearer {self.api_key}"
        return secrets.compare_digest(header, expected)

    def do_GET(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        if self.path.split("?", 1)[0].rstrip("/") not in ("/health", "/v1/health"):
            self._send_json(404, {"ok": False, "error": "not found"})
            return
        self._send_json(
            200,
            {
                "ok": True,
                "model": self.embedder.model,
                "dimensions": self.embedder.dimensions,
                "endpoints": ["/health", "/embed"],
            },
        )

    def do_POST(self) -> None:  # noqa: N802 - BaseHTTPRequestHandler API
        if self.path.split("?", 1)[0].rstrip("/") not in ("/embed", "/v1/embed"):
            self._send_json(404, {"ok": False, "error": "not found"})
            return
        if not self._authorized():
            self._send_json(401, {"ok": False, "error": "unauthorized"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"ok": False, "error": "invalid Content-Length"})
            return
        if length <= 0 or length > MAX_BODY_BYTES:
            self._send_json(413, {"ok": False, "error": "invalid request size"})
            return
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            self._send_json(400, {"ok": False, "error": "invalid JSON"})
            return
        texts = payload.get("input") if isinstance(payload, dict) else None
        if not isinstance(texts, list) or not texts or len(texts) > MAX_INPUTS:
            self._send_json(400, {"ok": False, "error": "`input` must be a non-empty array"})
            return
        if any(not isinstance(text, str) or len(text) > MAX_TEXT_CHARS for text in texts):
            self._send_json(400, {"ok": False, "error": "each input must be a bounded string"})
            return
        try:
            vectors = self.embedder.embed(texts)
        except EmbedError as exc:
            self._send_json(503, {"ok": False, "error": str(exc)})
            return
        self._send_json(
            200,
            {
                "data": [{"embedding": vector} for vector in vectors],
                "model": self.embedder.model,
                "dimensions": self.embedder.dimensions,
            },
        )


def main() -> None:
    EmbedHandler.embedder = build_embedder()
    EmbedHandler.api_key = os.environ.get("SERVE_API_KEY", "").strip() or None
    host = os.environ.get("EMBED_BIND", "127.0.0.1")
    port = int(os.environ.get("EMBED_PORT", "8010"))
    server = ThreadingHTTPServer((host, port), EmbedHandler)
    print(f"embed_server listening on http://{host}:{port} (model={EmbedHandler.embedder.model})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
