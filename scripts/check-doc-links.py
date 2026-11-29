#!/usr/bin/env python3
"""Check every relative link in the repository's Markdown docs.

Scans all ``*.md`` / ``*.mdx`` files (excluding vendored/generated trees) and
verifies that each relative link target exists on disk:

* inline links and images      ``[text](target)``
* reference-style definitions  ``[ref]: target``
* HTML attributes              ``href="..."`` / ``src="..."``
* intra-file anchors           ``[text](#anchor)`` must match a heading

Absolute paths that start with ``/`` (e.g. app routes like ``/daily-session``)
and external ``http(s)`` links are intentionally skipped — app routes are not
files.

Exit code 0 = no broken links, 1 = at least one broken link, so this can be
wired into CI as a hard gate.

Run: ``python3 scripts/check-doc-links.py`` (or ``npm run docs:links``).
"""

from __future__ import annotations

import os
import re
import sys
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

EXCLUDED_DIRS = {
    "node_modules", ".git", ".next", ".venv", "vendor", "dist", "coverage",
    ".mypy_cache", ".pytest_cache", ".ruff_cache", "output", ".platform-data",
    "__pycache__",
}
DOC_EXTENSIONS = (".md", ".mdx")

INLINE_LINK_RE = re.compile(r"\[[^\]]*\]\(([^)]+)\)")
REFERENCE_LINK_RE = re.compile(r"^\[[^\]]+\]:\s+(\S+)", re.M)
HTML_LINK_RE = re.compile(r'(?:href|src)="([^"]+)"')

EXTERNAL_SCHEMES = ("http://", "https://", "mailto:", "#")


def slugify(heading: str) -> str:
    heading = heading.strip().lower()
    heading = re.sub(r"[^\w\s-]", "", heading)
    return re.sub(r"\s+", "-", heading)


def headings_of(path: Path) -> set[str]:
    out: set[str] = set()
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        match = re.match(r"^#{1,6}\s+(.*)", line)
        if match:
            out.add(slugify(match.group(1)))
    return out


def doc_files() -> list[Path]:
    files: list[Path] = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDED_DIRS]
        for name in filenames:
            if name.endswith(DOC_EXTENSIONS):
                files.append(Path(dirpath) / name)
    return sorted(files)


def broken_links(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8", errors="replace")
    # Inline code spans and fenced code blocks document code patterns (e.g.
    # `<Link href="...">`), they are not links — scan prose only.
    text = re.sub(r"```.*?```", "", text, flags=re.S)
    text = re.sub(r"`[^`\n]*`", "", text)
    candidates: list[str] = []
    candidates += INLINE_LINK_RE.findall(text)
    candidates += REFERENCE_LINK_RE.findall(text)
    candidates += HTML_LINK_RE.findall(text)

    broken: list[str] = []
    for raw in candidates:
        target = raw.strip()
        if target.startswith(EXTERNAL_SCHEMES) or target.startswith(("{{", "/")):
            continue
        anchor: str | None = None
        if "#" in target:
            file_part, _, anchor = target.partition("#")
        else:
            file_part = target
        file_part = urllib.parse.unquote(file_part.split("?")[0])
        if not file_part and anchor:
            resolved = path
        else:
            resolved = (path.parent / file_part).resolve()
        if not resolved.exists():
            broken.append(raw)
            continue
        if anchor and resolved.suffix in DOC_EXTENSIONS:
            if anchor.lower() not in headings_of(resolved):
                broken.append(raw)
    return broken


def main() -> int:
    broken: list[tuple[Path, str]] = []
    for path in doc_files():
        for link in broken_links(path):
            broken.append((path, link))

    for path, link in broken:
        print(f"{path.relative_to(ROOT)}: broken link -> {link}")

    checked = len(doc_files())
    if broken:
        print(f"\nFAIL: {len(broken)} broken link(s) across {checked} Markdown file(s).")
        return 1
    print(f"OK: no broken links across {checked} Markdown file(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
