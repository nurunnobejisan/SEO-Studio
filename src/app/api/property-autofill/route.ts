import { NextResponse } from "next/server";
import { parseHtmlPage } from "@/core/crawler";
import { readTextCapped, safeFetch } from "@/lib/security/egress";

export const runtime = "nodejs";

const KNOWN_BRANDS = [
  "Waldorf Astoria",
  "Conrad",
  "Canopy",
  "Curio Collection",
  "Tapestry Collection",
  "Tempo by Hilton",
  "Motto by Hilton",
  "Signia by Hilton",
  "DoubleTree",
  "Embassy Suites",
  "Homewood Suites",
  "Home2 Suites",
  "Hilton Garden Inn",
  "Hampton Inn",
  "Tru by Hilton",
  "Spark by Hilton",
  "Hilton",
  "Autograph Collection",
  "Tribute Portfolio",
  "Marriott",
  "Hyatt",
];

function inferBrand(text: string): string {
  const lower = text.toLowerCase();
  for (const brand of KNOWN_BRANDS) {
    if (lower.includes(brand.toLowerCase())) {
      return brand;
    }
  }
  return "Independent";
}

function extractCityStateFromTitle(text: string): { city: string; state: string } {
  const match = text.match(/\b([A-Z][a-zA-Z\s.-]{1,24}),\s*([A-Z]{2})\b/);
  if (match) {
    return { city: match[1].trim(), state: match[2].trim().toUpperCase() };
  }
  return { city: "", state: "" };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { url?: string };
    const rawUrl = (body.url ?? "").trim();
    if (!rawUrl) {
      return NextResponse.json({ error: "Property URL is required." }, { status: 400 });
    }

    const { response: res, requestedUrl } = await safeFetch(
      rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`,
      {
        headers: {
          "User-Agent": "NurunnobeMarketingSEOBot/1.0 (+https://github.com/nurunnobejisan)",
          Accept: "text/html,application/xhtml+xml",
        },
      },
      { timeoutMs: 7000, maxRedirects: 3 },
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `Could not fetch URL (HTTP ${res.status}).` },
        { status: 400 },
      );
    }

    const html = await readTextCapped(res);
    const finalUrl = res.url || requestedUrl;
    const parsed = parseHtmlPage(html, finalUrl);

    let name = "";
    let city = "";
    let state = "";
    let brand = "";

    const jsonLdNodes: Record<string, unknown>[] = [];
    for (const block of parsed.jsonLd) {
      try {
        const raw = JSON.parse(block) as unknown;
        const list = Array.isArray(raw) ? raw : [raw];
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const obj = item as Record<string, unknown>;
          if (Array.isArray(obj["@graph"])) {
            for (const g of obj["@graph"]) {
              if (g && typeof g === "object") jsonLdNodes.push(g as Record<string, unknown>);
            }
          } else {
            jsonLdNodes.push(obj);
          }
        }
      } catch {
        // ignore invalid JSON-LD block
      }
    }

    for (const obj of jsonLdNodes) {
      const types = Array.isArray(obj["@type"])
        ? obj["@type"].map(String)
        : typeof obj["@type"] === "string"
          ? [obj["@type"]]
          : [];
      const isEntity = types.some((t) =>
        /^(?:Organization|Corporation|WebSite|Hotel|LodgingBusiness|LocalBusiness|Restaurant|Store)$/i.test(
          t,
        ),
      );
      if (typeof obj.name === "string" && obj.name.trim() && (!name || isEntity)) {
        name = obj.name.trim();
      }
      const addr = obj.address as Record<string, unknown> | undefined;
      if (addr && typeof addr === "object") {
        if (typeof addr.addressLocality === "string" && !city) city = addr.addressLocality.trim();
        if (typeof addr.addressRegion === "string" && !state) {
          state = addr.addressRegion.trim().slice(0, 2).toUpperCase();
        }
      }
      const b = obj.brand as Record<string, unknown> | string | undefined;
      if (typeof b === "string" && !brand) brand = b.trim();
      else if (b && typeof b === "object" && typeof b.name === "string" && !brand) {
        brand = b.name.trim();
      }
    }

    const titleText = parsed.title ?? parsed.openGraph["og:title"] ?? "";
    const siteName = parsed.openGraph["og:site_name"]?.trim() ?? "";
    const h1Text = parsed.h1H6.find((h) => h.level === 1)?.text ?? "";

    if (!name) {
      name = (
        siteName ||
        titleText.split("|")[0] ||
        titleText.split("–")[0] ||
        titleText.split("—")[0] ||
        h1Text ||
        new URL(finalUrl).hostname.replace(/^www\./, "")
      ).trim();
    }

    if (!city || !state) {
      const fromText = extractCityStateFromTitle(`${titleText} ${parsed.metaDescription ?? ""} ${h1Text}`);
      if (!city) city = fromText.city;
      if (!state) state = fromText.state;
    }

    if (!brand) {
      const known = inferBrand(`${name} ${titleText} ${finalUrl}`);
      if (known !== "Independent") {
        brand = known;
      } else if (siteName) {
        brand = siteName;
      } else {
        const titleTail = titleText.split(/[|–—]/).slice(1).join(" ").trim();
        brand = (titleTail && titleTail.length <= 40 ? titleTail : name) || "Independent";
      }
    }

    return NextResponse.json({
      property: {
        name,
        brand,
        city,
        state,
        url: finalUrl,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Auto-detect failed." },
      { status: 400 },
    );
  }
}

