const OLLAMA_BASE_URL = "http://localhost:11434";
const DEFAULT_MODEL = "seo-studio:9b";

export interface GeoProbeResult {
  extractabilityScore: number | null;
  factsFound: string[];
  ambiguities: string[];
  model: string;
  provenance: "estimated" | "unavailable";
  reason?: string;
}

export async function runOllamaGeoProbe(input: {
  contentChunk: string;
  localInferenceConsent: boolean;
  model?: string;
}): Promise<GeoProbeResult> {
  const model = input.model ?? DEFAULT_MODEL;

  if (!input.localInferenceConsent) {
    return {
      extractabilityScore: null,
      factsFound: [],
      ambiguities: [],
      model,
      provenance: "unavailable",
      reason: "local_inference_consent_disabled",
    };
  }

  const prompt = [
    "You are an empirical GEO (Generative Engine Optimization) passage extractability evaluator.",
    "Given the following webpage content chunk, return strict JSON with keys:",
    '- "extractabilityScore": integer 0-100',
    '- "factsFound": array of short verifiable fact strings',
    '- "ambiguities": array of ambiguous claims or missing entity disambiguations',
    "",
    "Content:",
    input.contentChunk.slice(0, 3000),
  ].join("\n");

  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: "json",
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return {
        extractabilityScore: null,
        factsFound: [],
        ambiguities: [],
        model,
        provenance: "unavailable",
        reason: `ollama_http_${res.status}`,
      };
    }

    const data = (await res.json()) as { response?: string; model?: string };
    const parsed = JSON.parse(data.response ?? "{}") as {
      extractabilityScore?: number;
      factsFound?: string[];
      ambiguities?: string[];
    };

    return {
      extractabilityScore:
        typeof parsed.extractabilityScore === "number"
          ? Math.max(0, Math.min(100, Math.round(parsed.extractabilityScore)))
          : 50,
      factsFound: Array.isArray(parsed.factsFound) ? parsed.factsFound.slice(0, 10) : [],
      ambiguities: Array.isArray(parsed.ambiguities) ? parsed.ambiguities.slice(0, 10) : [],
      model: data.model ?? model,
      provenance: "estimated",
    };
  } catch {
    return {
      extractabilityScore: null,
      factsFound: [],
      ambiguities: [],
      model,
      provenance: "unavailable",
      reason: "ollama_offline",
    };
  }
}
