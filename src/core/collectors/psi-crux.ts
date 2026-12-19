export interface PsiCruxReport {
  url: string;
  strategy: "mobile" | "desktop";
  provenance: "measured" | "unavailable";
  performanceScore: number | null;
  seoScore: number | null;
  accessibilityScore: number | null;
  lcpMs: number | null;
  inpMs: number | null;
  cls: number | null;
  ttfbMs: number | null;
  error?: string;
  collectedAt: string;
}

export async function collectPsiCrux(
  url: string,
  strategy: "mobile" | "desktop" = "mobile"
): Promise<PsiCruxReport> {
  const collectedAt = new Date().toISOString();
  try {
    const endpoint = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    endpoint.searchParams.set("url", url);
    endpoint.searchParams.set("strategy", strategy);
    endpoint.searchParams.append("category", "performance");
    endpoint.searchParams.append("category", "seo");
    endpoint.searchParams.append("category", "accessibility");
    if (process.env.GOOGLE_PSI_API_KEY) {
      endpoint.searchParams.set("key", process.env.GOOGLE_PSI_API_KEY);
    }

    const res = await fetch(endpoint.toString(), { signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
      return {
        url,
        strategy,
        provenance: "unavailable",
        performanceScore: null,
        seoScore: null,
        accessibilityScore: null,
        lcpMs: null,
        inpMs: null,
        cls: null,
        ttfbMs: null,
        error: `PSI HTTP ${res.status}`,
        collectedAt,
      };
    }

    const json = (await res.json()) as {
      lighthouseResult?: {
        categories?: {
          performance?: { score?: number };
          seo?: { score?: number };
          accessibility?: { score?: number };
        };
        audits?: Record<string, { numericValue?: number }>;
      };
    };

    const cats = json.lighthouseResult?.categories ?? {};
    const audits = json.lighthouseResult?.audits ?? {};
    return {
      url,
      strategy,
      provenance: "measured",
      performanceScore:
        typeof cats.performance?.score === "number" ? Math.round(cats.performance.score * 100) : null,
      seoScore: typeof cats.seo?.score === "number" ? Math.round(cats.seo.score * 100) : null,
      accessibilityScore:
        typeof cats.accessibility?.score === "number"
          ? Math.round(cats.accessibility.score * 100)
          : null,
      lcpMs:
        typeof audits["largest-contentful-paint"]?.numericValue === "number"
          ? Math.round(audits["largest-contentful-paint"].numericValue)
          : null,
      inpMs:
        typeof audits["interaction-to-next-paint"]?.numericValue === "number"
          ? Math.round(audits["interaction-to-next-paint"].numericValue)
          : null,
      cls:
        typeof audits["cumulative-layout-shift"]?.numericValue === "number"
          ? Number(audits["cumulative-layout-shift"].numericValue.toFixed(3))
          : null,
      ttfbMs:
        typeof audits["server-response-time"]?.numericValue === "number"
          ? Math.round(audits["server-response-time"].numericValue)
          : null,
      collectedAt,
    };
  } catch (err) {
    return {
      url,
      strategy,
      provenance: "unavailable",
      performanceScore: null,
      seoScore: null,
      accessibilityScore: null,
      lcpMs: null,
      inpMs: null,
      cls: null,
      ttfbMs: null,
      error: err instanceof Error ? err.message : "Network error",
      collectedAt,
    };
  }
}
