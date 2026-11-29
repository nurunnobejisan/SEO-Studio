import { NextResponse } from "next/server";
import { z } from "zod";
import { generateClaudeText, isClaudeConfigured } from "@/core/claude";
import { getMetaDescPixelStatus } from "@/engine/pixelCalculator";
import { requireOperator } from "@/lib/security/operator";
import { clientKey, consume, RATE_LIMITS } from "@/lib/security/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUGGEST_TIMEOUT_MS = 10_000;

const requestSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(200),
  currentDescription: z.string().trim().max(500).optional(),
  propertyName: z.string().trim().max(150).optional(),
  brand: z.string().trim().max(120).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  url: z.string().trim().max(300).optional(),
});

export interface ScoredMetaSuggestion {
  text: string;
  charCount: number;
  pixelWidth: number;
  remainingPx: number;
  percentage: number;
  status: "Optimal" | "Warning" | "Over Budget";
  isOver: boolean;
}

function extractSuggestionStrings(raw: string): string[] {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const parsed = JSON.parse(cleaned) as unknown;
  if (Array.isArray(parsed)) {
    return parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 3);
  }
  if (parsed && typeof parsed === "object" && "suggestions" in parsed) {
    const arr = (parsed as { suggestions?: unknown }).suggestions;
    if (Array.isArray(arr)) {
      return arr.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 3);
    }
  }
  return [];
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("AI request timed out")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function POST(req: Request) {
  const auth = await requireOperator(req);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.message, code: auth.code }, { status: auth.status });
  }

  const rateResult = consume(
    `route:meta-suggest:${clientKey(req.headers)}`,
    RATE_LIMITS.aiGeneration
  );
  if (!rateResult.allowed) {
    return NextResponse.json(
      { error: "Too many AI suggestion requests. Please retry later.", code: "rate_limited" },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateResult.retryAfter),
          "X-RateLimit-Limit": String(RATE_LIMITS.aiGeneration.limit),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Math.ceil(rateResult.resetAt / 1000)),
        },
      }
    );
  }

  if (!isClaudeConfigured()) {
    return NextResponse.json({ error: "AI unavailable: no provider configured" }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const { title, currentDescription, propertyName, brand, city, state, url } = parsed.data;

  const contextLines = [
    `Page Title: ${title}`,
    propertyName ? `Property: ${propertyName}` : null,
    brand ? `Brand: ${brand}` : null,
    city || state ? `Location: ${[city, state].filter(Boolean).join(", ")}` : null,
    url ? `URL: ${url}` : null,
    currentDescription ? `Current Draft: ${currentDescription}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const systemPrompt =
    "You write concise, grounded SEO meta descriptions. " +
    "Never invent amenities, star ratings, prices, discounts, or metrics not provided in the input. " +
    "Respond strictly as JSON: {\"suggestions\": [\"...\", \"...\", \"...\"]} with exactly 3 unique descriptions, each 130-155 characters.";

  const userPrompt =
    `Write 3 distinct, factual meta descriptions based ONLY on this metadata:\n${contextLines}`;

  try {
    const raw = await withTimeout(
      generateClaudeText({
        system: systemPrompt,
        prompt: userPrompt,
        maxTokens: 512,
        taskId: "title-meta",
        task: "metadata_generation",
        brand: brand || propertyName,
      }),
      SUGGEST_TIMEOUT_MS
    );

    const texts = extractSuggestionStrings(raw);
    if (texts.length === 0) {
      return NextResponse.json({ error: "AI returned no usable suggestions" }, { status: 502 });
    }

    const suggestions: ScoredMetaSuggestion[] = texts.map((rawText) => {
      const text = rawText.replace(/\s+/g, " ").trim();
      const pixel = getMetaDescPixelStatus(text);
      return {
        text,
        charCount: text.length,
        pixelWidth: pixel.pixelWidth,
        remainingPx: pixel.remainingPx,
        percentage: pixel.percentage,
        status: pixel.status,
        isOver: pixel.isOver,
      };
    });

    return NextResponse.json({ suggestions });
  } catch (err) {
    const message = err instanceof Error ? err.message : "AI unavailable";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
