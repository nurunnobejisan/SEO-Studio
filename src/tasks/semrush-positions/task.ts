import { TaskExecutionError } from "@/tasks/keyword-research";
import { updateTaskRun, createTaskRun, type TaskRunFlag } from "@/core/runs";
import { convertSemrushPositionsToFinalFile, type SemrushPositionsConversionResult } from "./index";

export const SEMURGH_POSITIONS_TASK_ID = "semrush-positions";

export interface SemrushPositionsTaskResult {
  runId: string;
  taskId: string;
  status: "Done" | "Flagged";
  outputUrl: string | null;
  flags: TaskRunFlag[];
  retries: number;
  output: Record<string, unknown>;
}

/**
 * Task runner for the Semrush Organic Positions final-client-file conversion.
 * Accepts `{ propertyName, fileName?, text?, base64? }` and converts the
 * uploaded raw export into the property-named final client workbook.
 */
export async function runSemrushPositionsTask(rawInput: unknown): Promise<SemrushPositionsTaskResult> {
  const request = (rawInput ?? {}) as {
    propertyName?: string;
    fileName?: string;
    text?: string;
    base64?: string;
  };

  const runRecord = await createTaskRun({
    propertyId: null,
    taskId: SEMURGH_POSITIONS_TASK_ID,
    inputs: {
      propertyName: request.propertyName ?? null,
      fileName: request.fileName ?? null,
    },
  });

  const conversion: SemrushPositionsConversionResult = convertSemrushPositionsToFinalFile(request);

  if (!conversion.ok) {
    await updateTaskRun(runRecord.id, {
      status: "Flagged",
      flags: [{ code: "semrush-positions-rejected", message: conversion.error, severity: "error" }],
      outputUrl: null,
    });
    throw new TaskExecutionError(conversion.error, 422);
  }

  await updateTaskRun(runRecord.id, {
    status: "Done",
    flags: [],
    outputUrl: null,
    outputs: {
      filename: conversion.filename,
      rowCount: conversion.parsed.rows.length,
      columns: conversion.columns,
    },
  });

  return {
    runId: runRecord.id,
    taskId: SEMURGH_POSITIONS_TASK_ID,
    status: "Done",
    outputUrl: null,
    flags: [],
    retries: 0,
    output: {
      filename: conversion.filename,
      base64: conversion.workbook.base64,
      rowCount: conversion.parsed.rows.length,
      warnings: conversion.parsed.warnings,
    },
  };
}
