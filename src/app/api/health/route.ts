import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    status: "healthy",
    timestamp: new Date().toISOString(),
    runtime: {
      node: process.version,
      uptimeSec: Math.round(process.uptime()),
    },
    integrations: {
      supabaseConfigured: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      upstashConfigured: Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN),
      psiKeyConfigured: Boolean(process.env.GOOGLE_PSI_API_KEY),
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
      ollamaBaseUrl: process.env.OLLAMA_BASE_URL ? "configured" : "default-localhost",
    },
  });
}
