#!/usr/bin/env tsx
/**
 * CLI entrypoint for the strictly-typed SEO-Studio offline TypeScript SDK.
 *
 * Usage:
 *   npm run seo:model -- --url https://example.com --title "Demo Hotel" --brand "Demo"
 *   npm run seo:model -- --url https://example.com --language bn --mode deterministic
 */

import {
  OfflineSeoRunRequestSchema,
  OfflineTaskNameSchema,
  SeoLanguageSchema,
  runOfflineSeoTask,
} from "../src/core/ai/offline-seo-model";

function parseArgs(argv: string[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token?.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      result[key] = next;
      i += 1;
    } else {
      result[key] = "true";
    }
  }
  return result;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const url = args.url;
  if (!url) {
    console.error("Usage: seo-offline-model.ts --url <http/https URL> [--title ...] [--brand ...] [--city ...] [--language en|bn|bn-Latn] [--task full|metadata_generation|metadata_generation_bn|schema_generation|page_classification|entity_gap_analysis|rag_synthesis] [--mode auto|self|deterministic]");
    process.exit(2);
  }

  const task = OfflineTaskNameSchema.parse(args.task ?? "full");
  const language = SeoLanguageSchema.parse(args.language ?? "en");
  const mode = args.mode === "self" || args.mode === "deterministic" ? args.mode : "auto";

  const request = OfflineSeoRunRequestSchema.parse({
    task,
    mode,
    input: {
      url,
      ...(args.title ? { title: args.title } : {}),
      ...(args.description ? { metaDescription: args.description } : {}),
      ...(args.h1 ? { h1: args.h1 } : {}),
      ...(args.body ? { bodyText: args.body } : {}),
      ...(args.brand ? { brand: args.brand } : {}),
      ...(args.city ? { city: args.city } : {}),
      vertical: args.vertical ?? "general",
      targetLanguage: language,
      ...(args.keyword ? { focusKeyword: args.keyword } : {}),
    },
  });

  const output = await runOfflineSeoTask(request);
  console.log(JSON.stringify(output, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
