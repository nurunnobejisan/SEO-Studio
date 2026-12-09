import { NextRequest } from "next/server";
import { z } from "zod";
import { jsonNoStore, normalizeError } from "../_shared";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const inputSchema = z.object({
  provider: z.enum(["openrouter", "ollama"]),
  prompts: z.array(z.string().trim().min(1).max(800)).min(1).max(10),
  models: z.array(z.string().trim().min(1).max(160)).min(1).max(5),
});

function extractCitations(text: string): string[] {
  return [...new Set(text.match(/https?:\/\/[^\s\])}>"']+/g) ?? [])].slice(0, 20);
}

function loopbackUrl(raw: string): URL {
  const url = new URL(raw);
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) {
    throw new Error("Ollama URL must be an HTTP(S) URL without embedded credentials.");
  }
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("Ollama proxy only accepts a loopback URL to avoid sending visitor keys or prompts to an arbitrary host.");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("A hosted SEO-Studio server cannot reach Ollama on your computer. Use a local SEO-Studio server or connect Ollama directly from a browser-enabled local setup.");
  }
  url.pathname = "/";
  url.search = "";
  url.hash = "";
  return url;
}

async function readOpenRouter(response: Response): Promise<string> {
  const body = await response.json() as { choices?: Array<{ message?: { content?: unknown } }>; error?: { message?: string } };
  if (!response.ok) throw new Error(body.error?.message || `OpenRouter returned HTTP ${response.status}.`);
  const content = body.choices?.[0]?.message?.content;
  return typeof content === "string" ? content : "";
}

async function readOllama(response: Response): Promise<string> {
  const body = await response.json() as { message?: { content?: unknown }; error?: string };
  if (!response.ok) throw new Error(body.error || `Ollama returned HTTP ${response.status}.`);
  return typeof body.message?.content === "string" ? body.message.content : "";
}

export async function POST(request: NextRequest) {
  try {
    const parsed = inputSchema.safeParse(await request.json());
    if (!parsed.success) return jsonNoStore({ error: "Invalid AI visibility request." }, 400);
    const { provider, prompts, models } = parsed.data;
    const headerName = provider === "openrouter" ? "x-openrouter-key" : "x-ollama-url";
    const config = request.headers.get(headerName)?.trim() ?? "";
    if (!config) return jsonNoStore({ error: provider === "openrouter" ? "Add an OpenRouter key in Settings first." : "Add an Ollama URL in Settings first." }, 400);

    let base: string;
    let headers: Record<string, string>;
    if (provider === "openrouter") {
      base = "https://openrouter.ai/api/v1/chat/completions";
      headers = { Authorization: `Bearer ${config}`, "Content-Type": "application/json", Accept: "application/json" };
    } else {
      base = new URL("api/chat", loopbackUrl(config)).toString();
      headers = { "Content-Type": "application/json", Accept: "application/json" };
    }

    const pairs = prompts.flatMap((prompt) => models.map((model) => ({ prompt, model })));
    const results = await Promise.all(pairs.map(async ({ prompt, model }) => {
      try {
        const response = await fetch(base, {
          method: "POST",
          headers,
          body: JSON.stringify(provider === "openrouter"
            ? { model, messages: [{ role: "user", content: prompt }], max_tokens: 120, stream: false }
            : { model, messages: [{ role: "user", content: prompt }], options: { num_predict: 120 }, stream: false }),
          cache: "no-store",
          signal: AbortSignal.timeout(60_000),
        });
        const text = provider === "openrouter" ? await readOpenRouter(response) : await readOllama(response);
        return {
          prompt,
          model,
          text,
          citations: extractCitations(text),
          error: null,
        };
      } catch (error) {
        return { prompt, model, text: "", citations: [], error: normalizeError(error) };
      }
    }));
    return jsonNoStore({ results });
  } catch (error) {
    return jsonNoStore({ error: normalizeError(error) }, 400);
  }
}
