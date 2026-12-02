import { NextResponse } from "next/server";
import {
  DEFAULT_OFFLINE_MODEL_ID,
  KNOWN_SCHEMA_TYPE_LIST,
  OfflineSeoRunRequestSchema,
  OfflineTaskNameSchema,
  runOfflineSeoTask,
} from "@/core/ai/offline-seo-model";
import { isCustomModelConfigured } from "@/core/ai/custom-model";
import { getAiMode } from "@/core/ai/models";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  return NextResponse.json(
    {
      modelId: DEFAULT_OFFLINE_MODEL_ID,
      mode: getAiMode(),
      customModelConfigured: isCustomModelConfigured(),
      offlineCapable: true,
      tasks: OfflineTaskNameSchema.options,
      knownSchemaTypesCount: KNOWN_SCHEMA_TYPE_LIST.length,
    },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: { code: "invalid_json", message: "Request body must be valid JSON." } },
      { status: 400, headers: NO_STORE },
    );
  }

  const parsed = OfflineSeoRunRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "validation_error",
          message: "Input did not match the strict SEO offline model schema.",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
        },
      },
      { status: 400, headers: NO_STORE },
    );
  }

  const result = await runOfflineSeoTask(parsed.data);
  return NextResponse.json(result, { status: 200, headers: NO_STORE });
}
