#!/usr/bin/env node
/**
 * Build guard for #11: the trained client roster must never be bundled into
 * public JavaScript. Property names are only served by the operator-protected
 * /api/properties/search route after authentication.
 *
 * Usage: node scripts/check-no-roster-in-bundle.mjs [--dir .next/static]
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

const args = process.argv.slice(2);
const dirFlag = args.indexOf("--dir");
const target = resolve(dirFlag >= 0 ? args[dirFlag + 1] : ".next/static");
const root = resolve(import.meta.dirname ?? new URL(".", import.meta.url).pathname, "..");
const roster = JSON.parse(readFileSync(join(root, "src/data/trained-properties.json"), "utf8"));

function walk(path, out = []) {
  let entries;
  try {
    entries = readdirSync(path);
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = join(path, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (full.endsWith(".js")) out.push(full);
  }
  return out;
}

const needles = roster.slice(0, 20).map((p) => p.name).map((name) => JSON.stringify(name));
const leaks = [];
for (const file of walk(target)) {
  const source = readFileSync(file, "utf8");
  for (const needle of needles) {
    if (source.includes(needle)) leaks.push(`${file}: ${needle}`);
  }
}

if (leaks.length > 0) {
  console.error("Client roster names found in the public bundle:");
  for (const leak of leaks.slice(0, 20)) console.error(`  ${leak}`);
  process.exit(1);
}
console.log(`No trained-roster names found in ${target} (checked ${needles.length} names).`);
