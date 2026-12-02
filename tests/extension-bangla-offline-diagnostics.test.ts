import { describe, expect, it } from "vitest";
import {
  OFFLINE_MODEL_ID,
  runBanglaNormalizerDiagnostic,
  runOfflineSeoDiagnostic,
} from "../chrome-extension/src/engine/bangla-offline-diagnostics";
import type { PageAuditData } from "../chrome-extension/src/types/extension";

function makePage(overrides: Partial<PageAuditData> = {}): PageAuditData {
  return {
    url: "https://example.com/dhaka-hotel",
    origin: "https://example.com",
    pathname: "/dhaka-hotel",
    protocol: "https:",
    hostname: "example.com",
    title: "Dhaka Stay",
    metaDesc: "Book rooms in Dhaka with transparent rates and verified local amenities.",
    canonical: "https://example.com/dhaka-hotel",
    language: "en",
    h1Elements: ["Dhaka Stay"],
    h2Elements: ["Rooms"],
    h3Elements: [],
    images: [],
    schemas: [{ "@type": "Hotel", name: "Dhaka Stay" }],
    internalLinks: 3,
    externalLinks: 1,
    wordCount: 250,
    ...overrides,
  } as PageAuditData;
}

describe("Chrome MV3 banglish-normalizer & offline seo-studio:9b diagnostics", () => {
  it("detects Banglish tokens, canonicalizes variants, and warns on English-declared Banglish copy", () => {
    const page = makePage({
      language: "en",
      title: "Amader bhalo hotel dhonnobad valo kmn",
    });
    const bangla = runBanglaNormalizerDiagnostic(page);
    expect(bangla.banglishTokens.map((t) => t.canonical)).toContain("bhalo");
    expect(bangla.banglishTokens.map((t) => t.canonical)).toContain("kemon");
    expect(bangla.mixedScriptWarning).toBeTruthy();

    const offline = runOfflineSeoDiagnostic(page, bangla);
    expect(offline.modelId).toBe(OFFLINE_MODEL_ID);
    expect(offline.provenance).toBe("deterministic-offline");
    expect(offline.targetLanguage).toBe("bn-Latn");
  });

  it("computes measured Bengali pixel widths and detects Bengali script pages", () => {
    const page = makePage({
      language: "bn",
      title: "ঢাকার সেরা হোটেল ও রিসোর্ট বুকিং গাইড",
      metaDesc: "ঢাকার সেরা হোটেল ও রিসোর্ট সম্পর্কে যাচাইকৃত তথ্য ও বুকিং নির্দেশিকা দেখুন।",
      h1Elements: ["ঢাকার সেরা হোটেল"],
      h2Elements: ["রুম ও সুবিধা"],
    });
    const bangla = runBanglaNormalizerDiagnostic(page);
    expect(bangla.detected.language).toBe("bn");
    expect(bangla.detected.script).toBe("bengali");
    expect(bangla.titlePixelWidth).toBeGreaterThan(0);

    const offline = runOfflineSeoDiagnostic(page, bangla);
    expect(offline.targetLanguage).toBe("bn");
    expect(offline.detectedSchemas).toEqual(["Hotel"]);
  });
});
