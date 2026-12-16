export type AiProviderKind = "ollama_local" | "gemini_free" | "groq_free" | "openrouter_free" | "deterministic";

export interface AiProviderStatus {
  provider: AiProviderKind;
  label: string;
  online: boolean;
  model?: string;
}

export async function detectFreeAiProvider(): Promise<AiProviderStatus> {
  const isVercel = process.env.VERCEL === "1";
  const ollamaUrl = process.env.OLLAMA_BASE_URL || (isVercel ? "" : "http://localhost:11434");

  if (ollamaUrl) {
    try {
      const res = await fetch(`${ollamaUrl.replace(/\/$/, "")}/api/tags`, {
        signal: AbortSignal.timeout(1500),
      });
      if (res.ok) {
        return {
          provider: "ollama_local",
          label: "AI: Ollama Local",
          online: true,
          model: process.env.OLLAMA_MODEL || "qwen2.5-coder:14b",
        };
      }
    } catch {
      // fall through to cloud free tier
    }
  }

  if (process.env.GEMINI_API_KEY) {
    return {
      provider: "gemini_free",
      label: "AI: Gemini Free",
      online: true,
      model: "gemini-2.0-flash",
    };
  }

  if (process.env.GROQ_API_KEY) {
    return {
      provider: "groq_free",
      label: "AI: Groq Free",
      online: true,
      model: "llama-3.1-8b-instant",
    };
  }

  if (process.env.OPENROUTER_API_KEY) {
    return {
      provider: "openrouter_free",
      label: "AI: OpenRouter Free",
      online: true,
    };
  }

  return {
    provider: "deterministic",
    label: "Engine: Deterministic (Active)",
    online: true,
  };
}
