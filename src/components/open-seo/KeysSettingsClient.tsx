"use client";

import * as React from "react";
import { Check, Download, KeyRound, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getGscAccessToken, readByokSettings, saveByokSettings, setGscAccessToken, type ByokSettings } from "@/lib/storage/key-vault";
import { downloadWorkspaceBackup, importWorkspaceBackup } from "@/lib/storage/workspace-backup";
import { seedDemoWorkspace } from "@/lib/storage/demo-data";

const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const PKCE_STATE_KEY = "seo_studio_gsc_oauth_state";
const PKCE_VERIFIER_KEY = "seo_studio_gsc_pkce_verifier";

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function createPkcePair() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return { verifier, challenge: base64Url(new Uint8Array(digest)) };
}

function Field({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return <label className="block space-y-1.5">
    <span className="block text-sm font-medium text-text">{label}</span>
    {children}
    <span className="block text-xs leading-relaxed text-text-muted">{hint}</span>
  </label>;
}

const inputClass = "h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-text outline-none focus:border-brand";

export function KeysSettingsClient() {
  const [settings, setSettings] = React.useState<ByokSettings>({
    dataForSeoKey: "", openRouterKey: "", ollamaBaseUrl: "http://localhost:11434", gscClientId: "", shareProjectContextWithAi: false, serpLiveTaskPriceUsd: "0.002",
  });
  const [saved, setSaved] = React.useState(false);
  const [busy, setBusy] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [includeKeys, setIncludeKeys] = React.useState(false);
  const [importKeys, setImportKeys] = React.useState(false);
  const [gscConnected, setGscConnected] = React.useState(false);

  React.useEffect(() => {
    setSettings(readByokSettings());
    setGscConnected(Boolean(getGscAccessToken()));
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const returnedState = params.get("state");
    if (!code) return;
    const expectedState = window.sessionStorage.getItem(PKCE_STATE_KEY);
    const verifier = window.sessionStorage.getItem(PKCE_VERIFIER_KEY);
    const clientId = readByokSettings().gscClientId;
    window.sessionStorage.removeItem(PKCE_STATE_KEY);
    window.sessionStorage.removeItem(PKCE_VERIFIER_KEY);
    window.history.replaceState({}, "", window.location.pathname);
    if (!expectedState || returnedState !== expectedState || !verifier || !clientId) {
      setMessage("Search Console connection could not be verified. Start Connect again.");
      return;
    }
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const body = new URLSearchParams({
      client_id: clientId,
      code,
      code_verifier: verifier,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    });
    setBusy("gsc");
    void fetch("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body,
    }).then(async (response) => {
      const result = await response.json() as { access_token?: string; error_description?: string; error?: string };
      if (!response.ok || !result.access_token) throw new Error(result.error_description || result.error || "Google token exchange failed.");
      setGscAccessToken(result.access_token);
      setGscConnected(true);
      setMessage("Search Console is connected for this browser session. Its access token is held in memory.");
    }).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Search Console connection failed."))
      .finally(() => setBusy(""));
  }, []);

  const update = (key: keyof ByokSettings, value: string | boolean) => {
    setSettings((current) => ({ ...current, [key]: value }));
    setSaved(false);
  };

  const save = () => {
    saveByokSettings(settings);
    setSaved(true);
    setMessage("Keys and provider settings are saved in this browser.");
  };

  const testDataForSeo = async () => {
    setBusy("dataforseo"); setMessage("");
    try {
      const response = await fetch("/api/openseo/dataforseo?endpoint=appendix%2Fuser_data", {
        headers: { "X-DataForSEO-Key": settings.dataForSeoKey }, cache: "no-store",
      });
      const body = await response.json() as { error?: string; data?: { status_code?: number; tasks?: unknown[] } };
      if (!response.ok || body.data?.status_code && body.data.status_code >= 40000) throw new Error(body.error || "DataForSEO rejected this key.");
      setMessage("DataForSEO connection succeeded. This account check does not run a keyword or SERP task.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not connect to DataForSEO."); }
    finally { setBusy(""); }
  };

  const testAi = async (provider: "openrouter" | "ollama") => {
    setBusy(provider); setMessage("");
    try {
      const headers: Record<string, string> = provider === "openrouter"
        ? { "X-OpenRouter-Key": settings.openRouterKey }
        : { "X-Ollama-Url": settings.ollamaBaseUrl };
      const response = await fetch("/api/openseo/ai-probe", {
        method: "POST", headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ provider, models: [provider === "openrouter" ? "openai/gpt-4o-mini" : "qwen3.5:9b"], prompts: ["Reply with exactly OK." ] }),
        cache: "no-store",
      });
      const body = await response.json() as { results?: Array<{ text?: string; error?: string }>; error?: string };
      if (!response.ok) throw new Error(body.error || "Provider connection failed.");
      const result = body.results?.[0];
      if (result?.error) throw new Error(result.error);
      setMessage(`${provider === "openrouter" ? "OpenRouter" : "Ollama"} responded: ${(result?.text ?? "").slice(0, 120)}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Provider connection failed."); }
    finally { setBusy(""); }
  };

  const connectGsc = async () => {
    if (!settings.gscClientId.trim()) { setMessage("Add your Google OAuth client ID and save settings first."); return; }
    const { verifier, challenge } = await createPkcePair();
    const state = base64Url(crypto.getRandomValues(new Uint8Array(24)));
    window.sessionStorage.setItem(PKCE_STATE_KEY, state);
    window.sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
    const redirectUri = `${window.location.origin}${window.location.pathname}`;
    const authorization = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    authorization.search = new URLSearchParams({
      client_id: settings.gscClientId.trim(),
      redirect_uri: redirectUri,
      response_type: "code",
      scope: GSC_SCOPE,
      code_challenge: challenge,
      code_challenge_method: "S256",
      state,
      access_type: "online",
    }).toString();
    window.location.assign(authorization.toString());
  };

  const importFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!window.confirm("Importing replaces the projects and saved workspace data in this browser. Continue?")) return;
    setBusy("import"); setMessage("");
    try {
      const count = await importWorkspaceBackup(await file.text(), { importKeys });
      setMessage(`Imported ${count} project${count === 1 ? "" : "s"}. Refreshing the workspace…`);
      window.location.assign("/dashboard");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Import failed."); }
    finally { setBusy(""); }
  };

  return <div className="mx-auto max-w-4xl space-y-7 px-4 py-8 md:px-8">
    <header>
      <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-brand"><KeyRound className="h-4 w-4" /> Local settings</p>
      <h1 className="text-3xl font-semibold tracking-tight text-text">Keys & workspace backup</h1>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-text-muted">Credentials stay in this browser. Provider requests are sent only when you run an action or test a connection.</p>
    </header>

    <section className="space-y-5 rounded-xl border border-border bg-surface p-5 md:p-6">
      <h2 className="text-lg font-semibold text-text">Bring your own providers</h2>
      <Field label="DataForSEO API key" hint="Enter login:password or the Base64 encoding of login:password. It is stored in this browser’s local storage.">
        <input className={inputClass} type="password" autoComplete="off" value={settings.dataForSeoKey} onChange={(event) => update("dataForSeoKey", event.target.value)} placeholder="login:password or Base64" />
      </Field>
      <Field label="Live Google SERP price per 10 results (USD)" hint="Used for the rank-tracking pre-run estimate. The current public Live rate is $0.002; set the rate shown for your account. SEO-Studio does not change the request's depth or add paid SERP options.">
        <input className={inputClass} type="number" min="0" step="0.0001" inputMode="decimal" value={settings.serpLiveTaskPriceUsd} onChange={(event) => update("serpLiveTaskPriceUsd", event.target.value)} />
      </Field>
      <a className="text-sm text-brand hover:underline" href="https://dataforseo.com/pricing/serp" target="_blank" rel="noreferrer">Check DataForSEO SERP pricing</a>
      <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={() => void testDataForSeo()} disabled={busy !== "" || !settings.dataForSeoKey.trim()}>{busy === "dataforseo" ? "Checking…" : "Test DataForSEO"}</Button></div>
      <Field label="OpenRouter API key" hint="Used for prompt research and AI visibility comparisons. The demo connection test uses a short response.">
        <input className={inputClass} type="password" autoComplete="off" value={settings.openRouterKey} onChange={(event) => update("openRouterKey", event.target.value)} placeholder="sk-or-…" />
      </Field>
      <Button variant="secondary" onClick={() => void testAi("openrouter")} disabled={busy !== "" || !settings.openRouterKey.trim()}>{busy === "openrouter" ? "Checking…" : "Test OpenRouter"}</Button>
      <label className="flex items-start gap-2 rounded-md border border-border bg-canvas p-3 text-sm text-text">
        <input className="mt-1" type="checkbox" checked={settings.shareProjectContextWithAi} onChange={(event) => update("shareProjectContextWithAi", event.target.checked)} />
        <span><strong className="font-medium">Include saved project context in AI requests</strong><span className="mt-1 block text-xs leading-relaxed text-text-muted">Off by default. When enabled and saved, business details, goals, domains, competitors, target pages, locks, and recent changes are added to prompt research and visibility runs and sent to each selected provider. This also applies to a configured Ollama URL. The prompt you type is always sent.</span></span>
      </label>
      <Field label="Local Ollama URL" hint="Default: http://localhost:11434. A hosted server cannot reach your computer’s localhost; this proxy accepts loopback only and is for a local SEO-Studio server.">
        <input className={inputClass} type="url" value={settings.ollamaBaseUrl} onChange={(event) => update("ollamaBaseUrl", event.target.value)} />
      </Field>
      <Button variant="secondary" onClick={() => void testAi("ollama")} disabled={busy !== ""}>{busy === "ollama" ? "Checking…" : "Test Ollama"}</Button>
      <Field label="Google Search Console OAuth client ID" hint="Create a Google OAuth client for this app URL and add /settings/keys as an allowed redirect URI. The access token is held in memory for this browser session and is not exported.">
        <input className={inputClass} type="text" autoComplete="off" value={settings.gscClientId} onChange={(event) => update("gscClientId", event.target.value)} placeholder="…apps.googleusercontent.com" />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void connectGsc()} disabled={busy !== "" || gscConnected}>{gscConnected ? <><Check className="mr-2 h-4 w-4" />Connected</> : "Connect Search Console"}</Button>
        {gscConnected && <Button variant="ghost" onClick={() => { setGscAccessToken(null); setGscConnected(false); setMessage("Search Console disconnected."); }}>Disconnect</Button>}
      </div>
      <Button onClick={save}>{saved ? "Saved" : "Save provider settings"}</Button>
    </section>

    <section className="space-y-4 rounded-xl border border-border bg-surface p-5 md:p-6">
      <h2 className="text-lg font-semibold text-text">Workspace backup</h2>
      <p className="text-sm leading-relaxed text-text-muted">Export projects and their saved keywords, rank checks, audits, reports, prompts, and other browser data to JSON. Import replaces the current browser workspace.</p>
      <label className="flex items-start gap-2 text-sm text-text"><input type="checkbox" checked={includeKeys} onChange={(event) => setIncludeKeys(event.target.checked)} className="mt-1" /><span>Include DataForSEO and OpenRouter keys in the export file. Anyone with that file could use those keys.</span></label>
      <Button variant="secondary" onClick={() => void downloadWorkspaceBackup(includeKeys)}><Download className="mr-2 h-4 w-4" />Export Workspace (.json)</Button>
      <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-4">
        <p className="text-sm font-medium text-text">Preview the workspace without using provider credits</p>
        <p className="mt-1 text-xs leading-relaxed text-text-muted">Adds clearly labeled fictional examples to the active local project. Demo rows are not measured data.</p>
        <Button className="mt-3" variant="secondary" disabled={busy !== ""} onClick={() => { setBusy("demo"); void seedDemoWorkspace().then(() => setMessage("Fictional demo data was added to the active project.")).catch((error: unknown) => setMessage(error instanceof Error ? error.message : "Could not add demo data.")).finally(() => setBusy("")); }}>{busy === "demo" ? "Adding demo data…" : "Load Demo Data"}</Button>
      </div>
      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm font-medium text-text hover:bg-canvas"><Upload className="h-4 w-4" />Import Workspace (.json)<input className="sr-only" type="file" accept="application/json,.json" onChange={(event) => void importFile(event)} disabled={busy !== ""} /></label>
        <label className="flex items-center gap-2 text-sm text-text"><input type="checkbox" checked={importKeys} onChange={(event) => setImportKeys(event.target.checked)} />Import included keys too</label>
      </div>
      {message && <p role="status" className="rounded-md bg-canvas px-3 py-2 text-sm text-text-muted">{message}</p>}
    </section>
  </div>;
}
