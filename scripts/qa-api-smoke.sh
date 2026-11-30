#!/usr/bin/env bash
# Zero-env API smoke evidence. Start the production server with no AI/SEO env
# variables first, then run: BASE_URL=http://127.0.0.1:3000 bash scripts/qa-api-smoke.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
OUT_DIR="${OUT_DIR:-docs/assets/qa/evidence}"
mkdir -p "$OUT_DIR"

fetch() {
  local name="$1" method="$2" path="$3"
  local body="$OUT_DIR/${name}.json"
  local headers="$OUT_DIR/${name}.headers.txt"
  local -a args=(-sS -X "$method" -D "$headers" -o "$body")
  if [[ "$method" == "POST" ]]; then
    args+=(-H "Origin: ${BASE_URL}")
  fi
  curl "${args[@]}" "${BASE_URL}${path}"
  echo "$body"
}

STATUS_BODY="$(fetch ai-status GET /api/ai/status)"
TEST_BODY="$(fetch ai-test POST /api/ai/test)"
VERSION_BODY="$(fetch version GET /api/version)"
SUMMARY_BODY="$(fetch tasks-summary GET /api/tasks/summary)"
SESSION_BODY="$(fetch session GET /api/platform/session)"

STATUS_BODY="$STATUS_BODY" TEST_BODY="$TEST_BODY" VERSION_BODY="$VERSION_BODY" \
SUMMARY_BODY="$SUMMARY_BODY" SESSION_BODY="$SESSION_BODY" node - <<'NODE'
const fs = require("node:fs");
const read = (name) => JSON.parse(fs.readFileSync(process.env[name], "utf8"));
const status = read("STATUS_BODY");
const test = read("TEST_BODY");
const version = read("VERSION_BODY");
const session = read("SESSION_BODY");

const failures = [];
if (status.mode !== "self") failures.push(`mode=${status.mode}`);
if (status.configured !== false) failures.push(`configured=${status.configured}`);
if (!String(status.statusLabel).toLowerCase().includes("deterministic")) failures.push(`statusLabel=${status.statusLabel}`);
if (status.sourceBadge !== "Deterministic") failures.push(`sourceBadge=${status.sourceBadge}`);
if (test.source !== "deterministic") failures.push(`test.source=${test.source}`);
if (test.badge !== "Deterministic") failures.push(`test.badge=${test.badge}`);
if (test.ok !== true || !test.text) failures.push(`test.ok=${test.ok}`);
if (version.version !== "3.2.0") failures.push(`version=${version.version}`);
if (session.authenticated !== false) failures.push(`session.authenticated=${session.authenticated}`);

// Summary is intentionally only checked for parseability: it is empty in zero-env mode.
JSON.parse(fs.readFileSync(process.env.SUMMARY_BODY, "utf8"));

if (failures.length) {
  console.error("zero-env smoke failures: " + failures.join(", "));
  process.exit(1);
}
console.log("zero-env smoke passed: deterministic AI, version 3.2.0, unauthenticated session");
NODE
