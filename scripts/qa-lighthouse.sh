#!/usr/bin/env bash
# Reproducible Lighthouse QA for SEO & GEO Studio.
# Usage: BASE_URL=http://127.0.0.1:3000 bash scripts/qa-lighthouse.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
OUT_DIR="${OUT_DIR:-docs/assets/qa/lighthouse}"
mkdir -p "$OUT_DIR"

PAGES=(
  "home:/"
  "audit:/audit"
  "geo:/geo"
  "settings-ai:/settings/ai"
)

for page in "${PAGES[@]}"; do
  name="${page%%:*}"
  path="${page#*:}"
  report="$OUT_DIR/${name}.json"
  echo "lighthouse $name"
  # Chrome occasionally aborts trace recording on an otherwise healthy page
  # (NO_NAVSTART). Retry the capture before treating it as a regression.
  for attempt in 1 2 3; do
    if npx lighthouse "${BASE_URL}${path}" \
      --preset=desktop \
      --only-categories=performance,accessibility,best-practices,seo \
      --chrome-flags="--headless --no-sandbox --disable-dev-shm-usage" \
      --max-wait-for-load=60000 \
      --output=json \
      --output-path="$report" \
      --quiet; then
      break
    fi
    if [[ "$attempt" -eq 3 ]]; then
      echo "lighthouse $name failed after 3 attempts" >&2
      exit 1
    fi
    echo "retrying lighthouse $name ($((attempt + 1))/3)"
  done
  REPORT="$report" NAME="$name" node - <<'NODE'
const fs = require("node:fs");
const reportPath = process.env.REPORT;
const name = process.env.NAME;
const thresholds = {
  performance: 90,
  accessibility: 95,
  "best-practices": 90,
  seo: 95,
};
const data = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const failures = [];
for (const [category, min] of Object.entries(thresholds)) {
  const score = Math.round((data.categories?.[category]?.score ?? 0) * 100);
  if (score < min) failures.push(`${category}=${score} < ${min}`);
}
console.log(`${name}: ${Object.keys(thresholds).map((c) => `${c}=${Math.round((data.categories?.[c]?.score ?? 0) * 100)}`).join(" ")}`);
if (failures.length) {
  console.error(`${name} Lighthouse thresholds failed: ${failures.join(", ")}`);
  process.exit(1);
}
NODE
done

echo "lighthouse reports written to $OUT_DIR"
