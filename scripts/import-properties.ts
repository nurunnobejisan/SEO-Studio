/**
 * Private CLI importer for tenant-scoped properties (`SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`).
 *
 * Replaces static JSON checking into Git with authenticated Supabase ingestion:
 *
 *   npx tsx scripts/import-properties.ts --file ./private-properties.json --tenant org_hotel_group
 *   npx tsx scripts/import-properties.ts --file ./private-properties.json --tenant org_hotel_group --dry-run
 */
import fs from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { cleanTrainedProperties, type TrainedPropertyRecord } from "../src/data/property-hygiene";

interface CliOptions {
  file: string;
  tenant: string;
  dryRun: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let file = "";
  let tenant = "";
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--file" && argv[i + 1]) {
      file = argv[++i];
    } else if (arg === "--tenant" && argv[i + 1]) {
      tenant = argv[++i];
    } else if (arg === "--dry-run") {
      dryRun = true;
    }
  }

  if (!file.trim() || !tenant.trim()) {
    console.error(
      "Usage: npx tsx scripts/import-properties.ts --file <path.json> --tenant <organization_id> [--dry-run]"
    );
    process.exit(1);
  }

  return { file: path.resolve(process.cwd(), file.trim()), tenant: tenant.trim(), dryRun };
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const raw = await fs.readFile(opts.file, "utf8");
  const parsed = JSON.parse(raw) as TrainedPropertyRecord[];
  const cleaned = cleanTrainedProperties(parsed);

  const rows = cleaned.map((entry) => ({
    tenant_id: opts.tenant,
    name: entry.name.trim(),
    brand: entry.brand?.trim() || "",
    city: entry.city?.trim() || "",
    state: entry.state?.trim() || "",
    url: entry.url?.trim() || "",
    notes: [entry.category, entry.propertyType, entry.managementGroup].filter(Boolean).join(" · "),
    updated_at: new Date().toISOString(),
  }));

  console.log(
    `Prepared ${rows.length} clean property record(s) from ${path.relative(process.cwd(), opts.file)} for tenant '${opts.tenant}'`
  );

  if (opts.dryRun) {
    console.log("Dry-run complete (no Supabase writes attempted).");
    return;
  }

  const supabaseUrl = process.env.SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.");
    process.exit(1);
  }

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const BATCH_SIZE = 100;
  let imported = 0;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE);
    const { error } = await db
      .from("properties")
      .upsert(batch, { onConflict: "tenant_id,name,city,state" });
    if (error) {
      throw new Error(`Supabase upsert failed on batch ${i / BATCH_SIZE + 1}: ${error.message}`);
    }
    imported += batch.length;
  }

  console.log(`✅ Imported ${imported} property record(s) into tenant '${opts.tenant}'.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
