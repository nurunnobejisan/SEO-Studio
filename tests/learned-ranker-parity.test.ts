import { execFileSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import {
  isLearnedRankerEnabled,
  ML_LEARNED_RANKER_ENV,
  orderByLearnedEffect,
  predictLearnedEffect,
  type LearnedModel,
  type LearnedRow,
} from "../src/core/judgment/learned";

const MODEL: LearnedModel = {
  modelVersion: "outcome-ranker-v1",
  provenance: "estimated",
  signWeights: {
    positive: { "changeKind:metadata_generation": 1, "magnitudeBand:medium": 0.5 },
    neutral: { "changeKind:metadata_generation": -0.5 },
    negative: { "changeKind:metadata_generation": -1 },
  },
  bandWeights: {
    small: { "changeKind:metadata_generation": -0.5 },
    medium: { "changeKind:metadata_generation": 1, "magnitudeBand:medium": 0.5 },
    large: { "changeKind:metadata_generation": -1 },
  },
};

const ROW: LearnedRow = {
  changeKind: "metadata_generation",
  pageType: "hotel_landing",
  pack: "hotel",
  magnitudeBand: "medium",
};

const SCRIPT = `
import json, sys
from ml.judgment.predict import predict
payload = json.loads(sys.argv[1])
print(json.dumps(predict(payload["model"], payload["row"])))
`;

const previous = process.env[ML_LEARNED_RANKER_ENV];
afterEach(() => {
  if (previous === undefined) delete process.env[ML_LEARNED_RANKER_ENV];
  else process.env[ML_LEARNED_RANKER_ENV] = previous;
});

describe("learned ranker", () => {
  it("matches the Python predict implementation exactly", () => {
    const raw = execFileSync("python3", ["-c", SCRIPT, JSON.stringify({ model: MODEL, row: ROW })], {
      cwd: process.cwd(),
      encoding: "utf8",
    });
    const python = JSON.parse(raw) as Record<string, unknown>;
    const ts = predictLearnedEffect(MODEL, ROW);
    expect(ts.sign).toBe(python.sign);
    expect(ts.band).toBe(python.band);
    expect(ts.estimatedNetClicks).toBe(python.estimatedNetClicks);
    expect(ts.provenance).toBe("estimated");
  });

  it("is off by default and never drops rules findings", () => {
    delete process.env[ML_LEARNED_RANKER_ENV];
    expect(isLearnedRankerEnabled()).toBe(false);
    const items = [
      { ...ROW, id: "a" },
      { ...ROW, id: "b" },
    ];
    const off = orderByLearnedEffect(items, MODEL);
    expect(off).toHaveLength(2);
    expect(off.every((item) => item.estimatedEffect === null)).toBe(true);

    process.env[ML_LEARNED_RANKER_ENV] = "on";
    const on = orderByLearnedEffect(items, MODEL);
    expect(on.map((item) => item.id).sort()).toEqual(["a", "b"]);
    expect(on.every((item) => item.estimatedEffect?.provenance === "estimated")).toBe(true);
  });

  it("refuses PII-bearing rows", () => {
    expect(() =>
      predictLearnedEffect(MODEL, { ...ROW, url: "https://example.com/rooms" } as LearnedRow),
    ).toThrow(/PII-bearing key/);
  });
});
