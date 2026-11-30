#!/usr/bin/env bash
# Reproducible responsive QA captures for SEO & GEO Studio.
# Usage: BASE_URL=http://127.0.0.1:3000 bash scripts/qa-screenshots.sh
set -euo pipefail

BASE_URL="${BASE_URL:-http://127.0.0.1:3000}"
OUT_DIR="${OUT_DIR:-docs/assets/qa}"
mkdir -p "$OUT_DIR"

PAGES=(
  "home:/"
  "audit:/audit"
  "keywords:/keywords"
  "geo:/geo"
  "geo-visibility:/geo/visibility"
  "reports:/reports"
  "settings-ai:/settings/ai"
  "sign-in:/sign-in"
  "design-system:/dev/ui"
)
VIEWPORTS=("375,812" "768,1024" "1280,800" "1440,900")
THEMES=(light dark)

for page in "${PAGES[@]}"; do
  name="${page%%:*}"
  path="${page#*:}"
  for viewport in "${VIEWPORTS[@]}"; do
    width="${viewport%%,*}"
    for theme in "${THEMES[@]}"; do
      file="$OUT_DIR/${name}-${width}-${theme}.png"
      echo "capturing $name @ ${viewport} ${theme}"
      npx playwright screenshot \
        --viewport-size "$viewport" \
        --color-scheme "$theme" \
        --wait-for-timeout 800 \
        --timeout 30000 \
        "${BASE_URL}${path}" "$file"
    done
  done
done

echo "screenshots written to $OUT_DIR"
