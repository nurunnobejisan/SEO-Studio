import { NextResponse } from "next/server";
import { createTaskRun, updateTaskRun } from "@/core/runs";
import { runReferringDomainsConversion, ReferringDomainsError } from "@/tasks/semrush-referring-domains";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data." }, { status: 400 });
  }

  const propertyName = String(form.get("propertyName") ?? form.get("property.name") ?? "").trim();
  const propertyId = String(form.get("propertyId") ?? "").trim() || null;
  const ascoreThresholdRaw = form.get("ascoreThreshold");
  const ascoreThreshold = ascoreThresholdRaw === null || ascoreThresholdRaw === "" ? 6 : Number(ascoreThresholdRaw);
  const checkValidityRaw = String(form.get("checkValidity") ?? "true").toLowerCase();
  const checkValidity = !["false", "0", "off", "no"].includes(checkValidityRaw);

  const files = form.getAll("files").filter((v): v is File => typeof v !== "string");
  if (!propertyName) {
    return NextResponse.json({ error: "Select a property before running the Referring Domains converter." }, { status: 400 });
  }
  if (files.length === 0) {
    return NextResponse.json({ error: "Upload at least one Semrush Referring Domains CSV/XLSX file." }, { status: 400 });
  }

  const runRecord = await createTaskRun({
    propertyId,
    taskId: "semrush-referring-domains",
    inputs: {
      propertyName,
      ascoreThreshold,
      checkValidity,
      fileNames: files.map((f) => f.name),
    },
  });

  try {
    const inputFiles = await Promise.all(
      files.map(async (file) => ({ name: file.name, bytes: await file.arrayBuffer() })),
    );
    const output = await runReferringDomainsConversion({
      propertyName,
      files: inputFiles,
      ascoreThreshold,
      checkValidity,
    });

    const flags = [] as Array<{ code: string; message: string; severity: "warning" | "error" }>;
    if (!output.summary.validityChecked) {
      flags.push({
        code: "validity-not-checked",
        message: "Validity not checked. DNS/HTTP verification did not run; results are filtered by ascore only.",
        severity: "warning",
      });
    }
    if (output.summary.unverified > 0) {
      flags.push({
        code: "unverified-domains",
        message: `${output.summary.unverified} domain(s) could not be fully verified (bot block/challenge) but were kept because DNS resolves.`,
        severity: "warning",
      });
    }

    await updateTaskRun(runRecord.id, {
      status: "Done",
      outputs: output as unknown as Record<string, unknown>,
      flags,
      outputUrl: null,
    });

    return NextResponse.json({
      runId: runRecord.id,
      taskId: "semrush-referring-domains",
      status: "Done",
      outputUrl: null,
      flags,
      retries: 0,
      data: output,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Referring Domains conversion failed.";
    const statusCode = err instanceof ReferringDomainsError ? err.statusCode : 500;
    await updateTaskRun(runRecord.id, {
      status: "Flagged",
      flags: [{ code: "refdomains-error", message, severity: "error" }],
      outputUrl: null,
    });
    return NextResponse.json(
      { error: message, ...(err instanceof ReferringDomainsError && err.details ? { details: err.details } : {}) },
      { status: statusCode },
    );
  }
}
