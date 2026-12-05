import { runTaskPipeline, type PipelineResult } from "@/core/pipeline";
import { TaskExecutionError } from "@/tasks/keyword-research";
import { z } from "zod";
import { runReferringDomainsConversion } from "./run";
import type { ReferringDomainsRunOutput } from "./types";

const inputSchema = z.object({
  propertyId: z.string().uuid().optional(),
  property: z.object({
    name: z.string().min(1),
    brand: z.string().default("Independent"),
    city: z.string().default(""),
    state: z.string().default(""),
    url: z.string().url().optional(),
  }),
  ascoreThreshold: z.number().min(0).max(100).default(6),
  checkValidity: z.boolean().default(true),
  // base64-encoded files for JSON transport (the multipart endpoint is preferred)
  files: z.array(z.object({ name: z.string().min(1), contentBase64: z.string().min(1) })).min(1),
});

export async function runSemrushReferringDomainsTask(rawInput: unknown): Promise<PipelineResult<ReferringDomainsRunOutput>> {
  const parsed = inputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new TaskExecutionError("Invalid request", 400, { issues: parsed.error.issues });
  }
  const input = parsed.data;

  return runTaskPipeline<z.infer<typeof inputSchema>, { fileCount: number }, ReferringDomainsRunOutput, ReferringDomainsRunOutput>({
    taskId: "semrush-referring-domains",
    propertyId: input.propertyId,
    schema: inputSchema,
    rawInput: input,
    maxRetries: 0,
    fetchData: async () => ({ fileCount: input.files.length }),
    draftWithClaude: async () => {
      const files = input.files.map((f) => ({
        name: f.name,
        bytes: Buffer.from(f.contentBase64, "base64").buffer.slice(
          Buffer.from(f.contentBase64, "base64").byteOffset,
          Buffer.from(f.contentBase64, "base64").byteOffset + Buffer.from(f.contentBase64, "base64").byteLength,
        ),
      }));
      // normalize to ArrayBuffer
      const normalized = files.map((f) => {
        const buf = Buffer.from(input.files.find((x) => x.name === f.name)!.contentBase64, "base64");
        return { name: f.name, bytes: buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer };
      });
      return runReferringDomainsConversion({
        propertyName: input.property.name,
        files: normalized,
        ascoreThreshold: input.ascoreThreshold,
        checkValidity: input.checkValidity,
      });
    },
    validate: ({ draft }) => {
      const flags = [] as Array<{ code: string; message: string; severity: "warning" | "error" }>;
      if (!draft.summary.validityChecked) {
        flags.push({
          code: "validity-not-checked",
          message: "Validity not checked. DNS/HTTP verification did not run; results are filtered by ascore only.",
          severity: "warning",
        });
      }
      if (draft.summary.unverified > 0) {
        flags.push({
          code: "unverified-domains",
          message: `${draft.summary.unverified} domain(s) could not be fully verified (bot block/challenge) but were kept because DNS resolves.`,
          severity: "warning",
        });
      }
      return { valid: true, flags };
    },
    renderTemplate: async ({ draft }) => ({ outputUrl: null, output: draft }),
  });
}
