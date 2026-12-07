#!/usr/bin/env python3
"""Validate migration naming/order and PostgreSQL SQL syntax."""

import re
import sys
from pathlib import Path

try:
    from pglast import parse_plpgsql, parse_sql
    from pglast.parser import ParseError
except ImportError as error:
    raise SystemExit(
        "Missing migration parser; install it with: python3 -m pip install pglast==7.25"
    ) from error


ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS_DIR = ROOT / "supabase" / "migrations"
MIGRATION_NAME = re.compile(r"^(\d{4})_[a-z0-9_]+\.sql$")


def main() -> int:
    files = sorted(MIGRATIONS_DIR.glob("*.sql"))
    if not files:
        print(f"No SQL migrations found in {MIGRATIONS_DIR}", file=sys.stderr)
        return 1

    versions: list[int] = []
    for path in files:
        match = MIGRATION_NAME.fullmatch(path.name)
        if match is None:
            print(f"Invalid migration filename: {path.name}", file=sys.stderr)
            return 1
        if not path.read_text(encoding="utf-8").strip():
            print(f"Migration file is empty: {path.name}", file=sys.stderr)
            return 1
        versions.append(int(match.group(1)))

    expected = list(range(1, len(versions) + 1))
    if versions != expected:
        print(f"Migration versions must be sequential: found {versions}", file=sys.stderr)
        return 1

    failures = 0
    for path in files:
        try:
            source = path.read_text(encoding="utf-8")
            statements = parse_sql(source)
            for statement in statements:
                node = statement.stmt
                if node.__class__.__name__ != "CreateFunctionStmt":
                    continue
                language = next(
                    (
                        option.arg.sval
                        for option in node.options
                        if option.defname == "language"
                    ),
                    "",
                )
                if language.lower() == "plpgsql":
                    start = statement.stmt_location
                    end = start + statement.stmt_len if statement.stmt_len else len(source)
                    parse_plpgsql(source[start:end])
        except ParseError as error:
            print(f"{path.relative_to(ROOT)}: {error}", file=sys.stderr)
            failures += 1

    if failures:
        return 1
    print(f"Validated {len(files)} sequential SQL and PL/pgSQL migrations.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
