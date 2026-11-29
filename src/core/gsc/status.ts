import { getSearchConsoleClient, getWorkspaceAuth, isGoogleConfigured } from "./client";
import type { GscSite } from "./types";

export type GscConnectionState =
  | "missing_credentials"
  | "invalid_credentials"
  | "no_access"
  | "connected";

export interface GscStatusReport {
  state: GscConnectionState;
  /** The exact next action for the operator — never a generic "not connected". */
  nextStep: string;
  sites?: GscSite[];
  matchedSite?: string | null;
  serviceAccountEmail?: string | null;
  siteUrl?: string;
}

/** Best-effort service-account email for the "add this user" instruction. */
export function serviceAccountEmail(): string | null {
  const raw =
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
    (process.env.GOOGLE_SERVICE_ACCOUNT_B64
      ? Buffer.from(process.env.GOOGLE_SERVICE_ACCOUNT_B64, "base64").toString("utf-8")
      : "");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { client_email?: string };
    return parsed.client_email?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Try the domain property first, then the www URL (and the bare URL as a
 * fallback), and return whichever the service account can actually see.
 */
export function matchGscSite(propertyUrl: string | undefined, sites: GscSite[]): string | null {
  if (!propertyUrl) return null;
  let host = "";
  try {
    const parsed = new URL(propertyUrl);
    host = parsed.hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    // A domain property such as "sc-domain:example.com" is also accepted.
    host = propertyUrl.replace(/^sc-domain:/i, "").replace(/^https?:\/\//i, "").split("/")[0]
      .replace(/^www\./i, "")
      .toLowerCase();
  }
  if (!host) return null;
  const candidates = [`sc-domain:${host}`, `https://www.${host}/`, `https://${host}/`];
  return candidates.find((candidate) => sites.some((site) => site.siteUrl === candidate)) ?? null;
}

function errorStatus(error: unknown): number | null {
  const candidate = error as { code?: number; status?: number; response?: { status?: number } };
  return candidate?.code ?? candidate?.status ?? candidate?.response?.status ?? null;
}

/**
 * Diagnose Search Console connectivity with one of four exact states.
 * The Google client is injected indirectly via `client.ts` so tests stub it.
 */
export async function checkGscStatus(propertyUrl?: string): Promise<GscStatusReport> {
  if (!isGoogleConfigured()) {
    return {
      state: "missing_credentials",
      nextStep:
        "Base64-encode the service account JSON into GOOGLE_SERVICE_ACCOUNT_B64 in Vercel, add its email as a Restricted user in Search Console, then redeploy. See docs/SETUP_FREE_STACK.md.",
    };
  }

  // Parsing the JSON and exchanging the JWT happen here; both failures are
  // reported as invalid_credentials rather than a generic connection error.
  try {
    getWorkspaceAuth();
  } catch {
    return {
      state: "invalid_credentials",
      nextStep:
        "Decode GOOGLE_SERVICE_ACCOUNT_B64 and confirm it is valid JSON containing client_email and private_key. Replace the Vercel value and redeploy.",
      serviceAccountEmail: serviceAccountEmail(),
    };
  }

  let sites: GscSite[];
  try {
    const client = getSearchConsoleClient();
    const response = await client.sites.list();
    sites = (response.data.siteEntry ?? []).map((entry) => ({
      siteUrl: entry.siteUrl ?? "",
      permissionLevel: (entry.permissionLevel as GscSite["permissionLevel"]) || "siteFullUser",
    }));
  } catch (error) {
    const status = errorStatus(error);
    if (status === 403) {
      const email = serviceAccountEmail() ?? "the service-account email";
      return {
        state: "no_access",
        siteUrl: propertyUrl,
        serviceAccountEmail: email,
        nextStep: `In Search Console → Settings → Users and permissions, add ${email} as a Restricted user on ${propertyUrl || "this property"}, then retry.`,
      };
    }
    return {
      state: "invalid_credentials",
      serviceAccountEmail: serviceAccountEmail(),
      nextStep:
        "The service account token exchange failed. Check client_email/private_key in GOOGLE_SERVICE_ACCOUNT_B64, confirm the Search Console API is enabled, then redeploy.",
    };
  }

  const matchedSite = matchGscSite(propertyUrl, sites);
  if (propertyUrl && !matchedSite) {
    const email = serviceAccountEmail() ?? "the service-account email";
    return {
      state: "no_access",
      siteUrl: propertyUrl,
      matchedSite: null,
      sites,
      serviceAccountEmail: email,
      nextStep: `Add ${email} as a Restricted user for ${propertyUrl} in Search Console → Settings → Users and permissions, then retry.`,
    };
  }

  return {
    state: "connected",
    sites,
    matchedSite,
    nextStep: `Connected. ${sites.length} Search Console site${sites.length === 1 ? "" : "s"} visible${matchedSite ? `; using ${matchedSite}` : ""}.`,
  };
}
