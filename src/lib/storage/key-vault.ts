export interface ByokSettings {
  dataForSeoKey: string;
  openRouterKey: string;
  ollamaBaseUrl: string;
  gscClientId: string;
  shareProjectContextWithAi: boolean;
  serpLiveTaskPriceUsd: string;
}

export const BYOK_SETTINGS_KEY = "seo_studio_byok_settings_v1";

const DEFAULT_SETTINGS: ByokSettings = {
  dataForSeoKey: "",
  openRouterKey: "",
  ollamaBaseUrl: "http://localhost:11434",
  gscClientId: "",
  shareProjectContextWithAi: false,
  serpLiveTaskPriceUsd: "0.002",
};

let gscAccessToken: string | null = null;

export function readByokSettings(): ByokSettings {
  if (typeof window === "undefined") return { ...DEFAULT_SETTINGS };
  try {
    const raw = window.localStorage.getItem(BYOK_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const value = JSON.parse(raw) as Partial<ByokSettings>;
    return {
      dataForSeoKey: typeof value.dataForSeoKey === "string" ? value.dataForSeoKey : "",
      openRouterKey: typeof value.openRouterKey === "string" ? value.openRouterKey : "",
      ollamaBaseUrl: typeof value.ollamaBaseUrl === "string" ? value.ollamaBaseUrl : DEFAULT_SETTINGS.ollamaBaseUrl,
      gscClientId: typeof value.gscClientId === "string" ? value.gscClientId : "",
      shareProjectContextWithAi: value.shareProjectContextWithAi === true,
      serpLiveTaskPriceUsd: typeof value.serpLiveTaskPriceUsd === "string" && Number.isFinite(Number(value.serpLiveTaskPriceUsd)) && Number(value.serpLiveTaskPriceUsd) >= 0 ? value.serpLiveTaskPriceUsd : DEFAULT_SETTINGS.serpLiveTaskPriceUsd,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveByokSettings(settings: ByokSettings): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(BYOK_SETTINGS_KEY, JSON.stringify({
    dataForSeoKey: settings.dataForSeoKey.trim(),
    openRouterKey: settings.openRouterKey.trim(),
    ollamaBaseUrl: settings.ollamaBaseUrl.trim() || DEFAULT_SETTINGS.ollamaBaseUrl,
    gscClientId: settings.gscClientId.trim(),
    shareProjectContextWithAi: settings.shareProjectContextWithAi === true,
    serpLiveTaskPriceUsd: (settings.serpLiveTaskPriceUsd ?? DEFAULT_SETTINGS.serpLiveTaskPriceUsd).trim(),
  }));
}

export function getGscAccessToken(): string | null {
  return gscAccessToken;
}

export function setGscAccessToken(token: string | null): void {
  gscAccessToken = token?.trim() || null;
}

export function forgetGscAccessToken(): void {
  gscAccessToken = null;
}
