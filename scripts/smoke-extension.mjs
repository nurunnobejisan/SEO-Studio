#!/usr/bin/env node
/**
 * Unpacked MV3 extension smoke check (issue #25).
 *
 * Source mode (default) needs no build artifacts and is safe to run in CI.
 * With `--dist`, the script also verifies that `chrome-extension/dist/` is a
 * complete, loadable unpacked build: manifest parity, every referenced asset
 * present, and the three MVP signals plus popup/side-panel/background wiring
 * present in the emitted bundles. It never talks to the network and does not
 * package a ZIP or touch Chrome Web Store assets.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const EXT = join(ROOT, "chrome-extension");
const DIST = join(EXT, "dist");
const DIST_MODE = process.argv.includes("--dist");
const failures = [];

function read(path) {
  if (!existsSync(path)) {
    failures.push(`missing file: ${path.replace(`${ROOT}/`, "")}`);
    return "";
  }
  return readFileSync(path, "utf8");
}

function check(label, condition, detail = "") {
  const ok = Boolean(condition);
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail && !ok ? ` — ${detail}` : ""}`);
  if (!ok) failures.push(label);
  return ok;
}

function includesAll(text, needles) {
  return needles.every((needle) => text.includes(needle));
}

function assetRefs(html) {
  return [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((match) => match[1]);
}

const manifestSource = read(join(EXT, "public", "manifest.json"));
const manifest = manifestSource ? JSON.parse(manifestSource) : {};
const popupSource = read(join(EXT, "src", "popup", "PopupApp.tsx"));
const sidePanelSource = read(join(EXT, "src", "sidepanel", "SidePanelApp.tsx"));
const contentSource = read(join(EXT, "src", "content", "index.ts"));
const backgroundSource = read(join(EXT, "src", "background", "index.ts"));
const geoCardSource = read(join(EXT, "src", "components", "GeoVisibilityCard.tsx"));
const popupHtmlSource = read(join(EXT, "popup.html"));
const sidePanelHtmlSource = read(join(EXT, "sidepanel.html"));

console.log("SEO & GEO Studio — unpacked MV3 extension smoke check");
console.log(`mode: ${DIST_MODE ? "source + dist" : "source only"}`);

// MV3 manifest and entry points.
check("manifest_version is 3", manifest.manifest_version === 3);
check(
  "manifest entry points are declared",
  manifest.action?.default_popup === "popup.html" &&
    manifest.side_panel?.default_path === "sidepanel.html" &&
    manifest.background?.service_worker === "background.js" &&
    manifest.content_scripts?.[0]?.js?.includes("content.js")
);
check(
  "HTML pages mount React roots",
  includesAll(popupHtmlSource, ['id="root"', "/src/popup/main.tsx"]) &&
    includesAll(sidePanelHtmlSource, ['id="root"', "/src/sidepanel/main.tsx"])
);

// Popup → content script messaging, side-panel launcher, and on-page signals.
check(
  "popup sends EXTRACT_PAGE_DATA and opens the side panel",
  includesAll(popupSource, [
    "chrome.tabs.sendMessage",
    '"EXTRACT_PAGE_DATA"',
    "chrome.sidePanel.open",
    '"OPEN_SIDEPANEL"',
    "Open Full Side Panel Workspace",
  ])
);
check(
  "popup renders existing on-page SEO signals",
  includesAll(popupSource, ["Title:", "Meta Description Pixel Meter", "Headings", "Images Alt"])
);

// Side panel tabs are additive and all still present.
check(
  "side panel keeps all eight tab labels",
  includesAll(sidePanelSource, [
    ">Overview<",
    ">Live Audit<",
    ">Compare<",
    ">Studio<",
    ">Dataset<",
    ">Overlays<",
    ">Batch<",
    ">Settings<",
  ])
);
check(
  "side panel still requests page extraction",
  includesAll(sidePanelSource, ['"EXTRACT_PAGE_DATA"', "pageData.schemas", "GeoVisibilityCard"])
);

// Structured-data snapshot and AI-visibility hints.
check(
  "content script extracts JSON-LD and answers page-data messages",
  includesAll(contentSource, ["chrome.runtime.onMessage.addListener", "EXTRACT_PAGE_DATA", "application/ld+json"])
);
check(
  "AI-visibility card labels provenance",
  includesAll(geoCardSource, ["GEO · AI Visibility", "measured", "estimated", "unavailable"])
);

// Background messaging.
check(
  "background service worker bridges side-panel and content messaging",
  includesAll(backgroundSource, [
    "chrome.runtime.onMessage.addListener",
    "OPEN_SIDEPANEL",
    "chrome.sidePanel",
    "setPanelBehavior",
  ])
);

if (DIST_MODE) {
  const distManifest = read(join(DIST, "manifest.json"));
  check(
    "dist manifest matches the source manifest",
    distManifest === manifestSource,
    "run `npm run extension:build` from a clean install first"
  );
  for (const file of ["popup.html", "sidepanel.html", "options.html", "background.js", "content.js"]) {
    check(`dist/${file} exists`, existsSync(join(DIST, file)));
  }
  for (const icon of Object.values(manifest.icons ?? {})) {
    check(`dist/${icon} exists`, existsSync(join(DIST, icon)));
  }

  const popupHtml = read(join(DIST, "popup.html"));
  const sidePanelHtml = read(join(DIST, "sidepanel.html"));
  const refs = [...new Set([...assetRefs(popupHtml), ...assetRefs(sidePanelHtml)])];
  check("built HTML pages reference hashed assets", refs.some((ref) => /\.js$/.test(ref)));
  for (const ref of refs) {
    check(`dist${ref} exists`, existsSync(join(DIST, ref.slice(1))));
  }

  const popupBundle = refs.find((ref) => ref.includes("popup-") && ref.endsWith(".js"));
  const sidePanelBundle = refs.find((ref) => ref.includes("sidepanel-") && ref.endsWith(".js"));
  const popupJs = popupBundle ? read(join(DIST, popupBundle.slice(1))) : "";
  const sidePanelJs = sidePanelBundle ? read(join(DIST, sidePanelBundle.slice(1))) : "";
  check(
    "built popup bundle keeps messaging and launcher",
    includesAll(popupJs, ["EXTRACT_PAGE_DATA", "Open Full Side Panel Workspace", "sidePanel"])
  );
  check(
    "built side-panel bundle keeps tabs, schema and GEO card",
    includesAll(sidePanelJs, ["Live Audit", "Overview", "EXTRACT_PAGE_DATA", "application/ld+json", "AI Visibility"])
  );

  const contentJs = read(join(DIST, "content.js"));
  const backgroundJs = read(join(DIST, "background.js"));
  check(
    "built content script is a classic IIFE with JSON-LD extraction",
    !/^\s*(import|export)\s/m.test(contentJs) &&
      includesAll(contentJs, ["EXTRACT_PAGE_DATA", "application/ld+json"])
  );
  check(
    "built background worker keeps messaging and side-panel wiring",
    includesAll(backgroundJs, ["onMessage", "OPEN_SIDEPANEL", "sidePanel"])
  );
  check("no Web Store assets are produced", !existsSync(join(DIST, "store-assets")));
}

if (failures.length > 0) {
  console.error(`\nFAILED ${failures.length} check(s):`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}

console.log(`\nAll ${DIST_MODE ? "source + dist" : "source"} smoke checks passed.`);
console.log("Unpacked load: chrome://extensions → Developer mode → Load unpacked → chrome-extension/dist");
