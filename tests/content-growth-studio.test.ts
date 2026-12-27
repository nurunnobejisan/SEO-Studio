import { describe, expect, it } from "vitest";
import { classifyMultilingualIntent, detectCannibalization } from "@/core/content/topic-cluster";

describe("Content Growth Studio", () => {
  it("classifies Bangla, Banglish, and English search intent", () => {
    expect(classifyMultilingualIntent("dhaka hotel dam koto")).toBe("transactional");
    expect(classifyMultilingualIntent("সেরা হোটেল রিভিউ")).toBe("commercial");
    expect(classifyMultilingualIntent("how to optimize schema")).toBe("informational");
  });

  it("detects keyword cannibalization across multiple URLs", () => {
    const conflicts = detectCannibalization([
      { keyword: "dhaka hotel", url: "https://example.com/a" },
      { keyword: "dhaka hotel", url: "https://example.com/b" },
      { keyword: "spa", url: "https://example.com/spa" },
    ]);
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].normalizedKeyword).toBe("dhaka hotel");
    expect(conflicts[0].urls).toHaveLength(2);
  });
});
