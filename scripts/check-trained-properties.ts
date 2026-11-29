/**
 * Check / clean property dataset JSON (defaults to src/data/demo-properties.json).
 *
 *   npx tsx scripts/check-trained-properties.ts          # report, exit 1 on placeholders/stubs
 *   npx tsx scripts/check-trained-properties.ts --write  # remove placeholders + stubs in place
 *
 * Same-name records that differ in url/category are listed under "review" and
 * never removed automatically — see src/data/property-hygiene.ts.
 */
import fs from "node:fs";
import path from "node:path";
import {
  analyzeTrainedProperties,
  cleanTrainedProperties,
  type TrainedPropertyRecord,
} from "../src/data/property-hygiene";

const FILE = path.resolve(__dirname, "../src/data/demo-properties.json");
const write = process.argv.includes("--write");

const list = JSON.parse(fs.readFileSync(FILE, "utf8")) as TrainedPropertyRecord[];
const report = analyzeTrainedProperties(list);

console.log(`demo-properties.json: ${list.length} records`);
for (const i of report.placeholders) console.log(`  placeholder  #${i} "${list[i].name}"`);
for (const s of report.stubs) console.log(`  stub         #${s.index} "${s.name}" (kept #${s.keptIndex})`);
for (const r of report.review) {
  console.log(`  review       "${r.name}" #${r.indexes.join(", #")} — differs in: ${r.differs.join(", ") || "nothing"}`);
}

const removable = report.placeholders.length + report.stubs.length;

if (write) {
  const cleaned = cleanTrainedProperties(list);
  fs.writeFileSync(FILE, `${JSON.stringify(cleaned, null, 2)}\n`);
  console.log(`✅ wrote ${cleaned.length} records (removed ${list.length - cleaned.length})`);
} else if (removable > 0) {
  console.error(`✖ ${removable} placeholder/stub record(s). Run with --write to remove them.`);
  process.exit(1);
} else {
  console.log(`✅ no placeholders or stubs (${report.review.length} same-name pair(s) left for human review)`);
}
