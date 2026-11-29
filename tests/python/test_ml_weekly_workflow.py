#!/usr/bin/env python3
"""Static guard for the weekly dataset-refresh workflow (D-050).

The workflow is the only scheduled ML job. It may build datasets and open a
reports-only PR; it must never train, evaluate on a GPU, promote a model,
change a deployed environment, merge anything or write dataset rows to git.
Behavioural tests cannot see a step somebody adds next quarter, so the CI
suite asserts the contract directly from the YAML.
"""

from __future__ import annotations

import re
from pathlib import Path

import yaml

REPO_ROOT = Path(__file__).resolve().parents[2]
WORKFLOW = REPO_ROOT / ".github" / "workflows" / "ml-weekly-dataset-refresh.yml"


def workflow() -> dict:
    data = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    # YAML 1.1 reads the unquoted `on:` key as boolean True.
    data["on"] = data.get("on", data.get(True))
    return data


def run_blocks(data: dict) -> str:
    return "\n".join(
        step["run"]
        for job in data["jobs"].values()
        for step in job["steps"]
        if "run" in step
    )


def executable_scripts(data: dict) -> str:
    """Shell lines only — heredoc bodies are documentation, not commands."""
    kept: list[str] = []
    for job in data["jobs"].values():
        for step in job["steps"]:
            if "run" not in step:
                continue
            delimiter: str | None = None
            for line in step["run"].splitlines():
                stripped = line.strip()
                if delimiter is not None:
                    if stripped == delimiter or (
                        delimiter == "}" and stripped.startswith("} >")
                    ):
                        delimiter = None
                    continue
                heredoc = re.search(r"<<-?'?([A-Za-z_]+)'?", line)
                if heredoc:
                    delimiter = heredoc.group(1)
                    continue
                if stripped == "{":
                    delimiter = "}"
                    continue
                kept.append(line)
    return "\n".join(kept)


def test_only_approved_triggers_are_enabled() -> None:
    triggers = workflow()["on"]
    assert set(triggers) == {"schedule", "workflow_dispatch"}
    assert "push" not in triggers
    assert "pull_request" not in triggers
    assert "workflow_run" not in triggers


def test_permissions_are_least_privilege() -> None:
    assert workflow()["permissions"] == {"contents": "read", "pull-requests": "write"}


def test_secrets_are_read_only_dataset_credentials() -> None:
    text = WORKFLOW.read_text(encoding="utf-8")
    names = set(re.findall(r"secrets\.([A-Z0-9_]+)", text))
    assert names <= {
        "GITHUB_TOKEN",
        "ML_PRIVATE_DATASET_REPO",
        "ML_PRIVATE_DATASET_TOKEN",
    }


def test_scheduled_steps_never_train_promote_deploy_or_merge() -> None:
    scripts = executable_scripts(workflow())
    forbidden = (
        r"ml\.train\.dpo\b",
        r"ml\.train\.sft\b",
        r"ml\.train\.train\b",
        r"run_eval\.py",
        r"ml\.serve\.register\b",
        r"ml\.serve\.server\b",
        r"vercel\b",
        r"gh\s+pr\s+merge\b",
        r"gh\s+secret\s+set\b",
        r"gh\s+workflow\b",
        r"git\s+push\s+--force\b",
        r"git\s+push\s+origin\s+main\b",
        r"AI_ADAPTER_MODE",
        r"SERVE_API_KEY",
    )
    for pattern in forbidden:
        assert re.search(pattern, scripts) is None, f"scheduled job can {pattern}"


def test_only_reports_are_staged_and_row_keys_are_stripped() -> None:
    scripts = run_blocks(workflow())
    adds = re.findall(r"git\s+add\s+([^\n]+)", scripts)
    assert adds == ["ml/reports/weekly/"]
    for key in ("rows", "samples", "cases", "data", "results"):
        assert f'"{key}"' in scripts, f"report staging must strip {key}"
    assert "report.pop(key, None)" in scripts


def test_dataset_builders_write_only_to_gitignored_data_build() -> None:
    scripts = run_blocks(workflow())
    assert "python3 -m ml.train.build_sft" in scripts
    assert "python3 -m ml.train.build_dpo" in scripts
    assert "--out data/build/sft-v2.jsonl" in scripts
    assert "--out data/build/dpo-v2.jsonl" in scripts
    gitignore = (REPO_ROOT / ".gitignore").read_text(encoding="utf-8")
    assert any(line.strip() == "data/build/" for line in gitignore.splitlines())


def test_pr_is_a_reports_only_pr_with_human_next_steps() -> None:
    scripts = run_blocks(workflow())
    assert "--base main" in scripts
    assert 'BRANCH="ml/weekly-refresh/${DATE}"' in scripts
    assert "gh pr create" in scripts
    assert "--body-file pr-body.md" in scripts
    assert "Next steps (human actions):" in scripts
    assert "ml.serve.register" in scripts  # named as a human decision, not run
