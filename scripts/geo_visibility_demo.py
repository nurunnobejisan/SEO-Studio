"""Demo: AI visibility run on 5 intents x 3 languages using recorded answers."""

from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

import yaml

from python.geo_visibility.providers import RecordedProvider
from python.geo_visibility.runner import run_visibility


def main() -> None:
    root = Path(__file__).resolve().parent.parent
    intents = yaml.safe_load(
        (root / "src/packs/bangladesh-hotels/queries.yaml").read_text(encoding="utf-8")
    )["intents"][:5]
    entities = yaml.safe_load(
        (root / "src/packs/bangladesh-hotels/entities.yaml").read_text(encoding="utf-8")
    )["entities"]
    fixture_path = root / "data/geo_visibility/recorded_answers.json"
    fixture = json.loads(fixture_path.read_text(encoding="utf-8")) if fixture_path.exists() else {}

    provider = RecordedProvider(name="recorded", fixture=fixture)
    results = run_visibility(
        provider, intents, entities, n=3, out_dir=root / "data/geo_visibility/runs"
    )

    stats = defaultdict(lambda: defaultdict(lambda: {"mentioned": 0, "total": 0, "cited": 0}))
    for res in results:
        for brand, mention in res.mentions.items():
            cell = stats[brand][res.language]
            cell["total"] += 1
            if mention.mentioned:
                cell["mentioned"] += 1
            if mention.cited:
                cell["cited"] += 1

    print("Provider:", provider.name)
    print("Intents:", len(intents), "Languages: 3, Runs per cell: 3\n")
    for brand in [entity["brand"] for entity in entities]:
        print(f"Brand: {brand}")
        for lang in ("en", "bn", "banglish"):
            cell = stats[brand][lang]
            rate = cell["mentioned"] / cell["total"] if cell["total"] else 0.0
            print(f"  {lang:9s} mention_rate={rate:.2f} ({cell['mentioned']}/{cell['total']}) cited={cell['cited']}")
        print()


if __name__ == "__main__":
    main()
