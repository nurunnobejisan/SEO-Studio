import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
  extractClassifierFeatures,
  predictPageType,
  type ClassifierModel,
} from "../src/core/ai/page-classifier";

const FIXTURES = [
  {
    label: "hotel_homepage",
    input: {
      url: "https://heldout.example/rooms?utm=1",
      measured: {
        jsonLdTypes: ["Hotel", "WebPage"],
        h1Count: 1,
        hasBookingWidget: true,
        wordCount: 512,
      },
      text: "The hotel offers rooms, breakfast and a rooftop pool in the city centre.",
    },
  },
  {
    label: "faq",
    input: {
      url: "https://heldout.example/faq/all",
      measured: { jsonLdTypes: ["FAQPage"], h1Count: 0, hasBookingWidget: false, wordCount: 3 },
      text: "Questions and answers about check-in, parking, pets, breakfast and Wi-Fi.",
    },
  },
  {
    label: "article",
    input: {
      url: "https://heldout.example/blog/long-read",
      measured: { h1Count: 2, wordCount: 4096 },
      text: "A long guide to local attractions, neighborhoods and seasonal events for visitors.",
    },
  },
];

interface PythonResult {
  model: ClassifierModel;
  rows: Array<{
    features: Record<string, number>;
    label: string;
    probabilities: Record<string, number>;
  }>;
}

function runPython(): PythonResult {
  const script = `
import json, sys
sys.path.insert(0, ".")
from ml.retrieve.classifier import extract_features, predict, predict_proba, train
fixtures = json.load(sys.stdin)["fixtures"]
pairs = [(extract_features(f["input"]), f["label"]) for f in fixtures]
model = train(pairs)
print(json.dumps({
  "model": model,
  "rows": [
    {
      "features": extract_features(f["input"]),
      "label": predict(model, f["input"]),
      "probabilities": predict_proba(model, f["input"]),
    }
    for f in fixtures
  ],
}))
`;
  const proc = spawnSync("python3", ["-c", script], {
    cwd: process.cwd(),
    input: JSON.stringify({ fixtures: FIXTURES }),
    encoding: "utf8",
  });
  if (proc.status !== 0) {
    throw new Error(`python parity run failed: ${proc.stderr}`);
  }
  return JSON.parse(proc.stdout) as PythonResult;
}

function round6(values: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, Number(value.toFixed(6))]),
  );
}

describe("WP5 — Python/TypeScript classifier parity", () => {
  const python = runPython();

  it("extracts byte-identical features on shared fixtures", () => {
    for (const row of python.rows) {
      const input = FIXTURES[python.rows.indexOf(row)]!.input;
      expect(extractClassifierFeatures(input)).toEqual(row.features);
    }
  });

  it("predicts the same labels and probabilities", () => {
    for (const [index, row] of python.rows.entries()) {
      const result = predictPageType(python.model, FIXTURES[index]!.input);
      expect(result.label).toBe(row.label);
      expect(round6(result.probabilities)).toEqual(round6(row.probabilities));
    }
  });

  it("refuses a model trained with a different feature hash", () => {
    expect(() =>
      predictPageType({ ...python.model, featureHash: "blake2b-8" }, FIXTURES[0]!.input),
    ).toThrow("unsupported classifier feature hash");
  });
});
