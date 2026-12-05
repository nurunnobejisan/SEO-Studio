import type { ReferringDomainsRunOutput } from "./types";

export function validateReferringDomainsOutput(output: ReferringDomainsRunOutput) {
  const flags = [] as Array<{ code: string; message: string; severity: "warning" | "error" }>;
  if (!output.summary.validityChecked) {
    flags.push({ code: "validity-not-checked", message: "Validity not checked.", severity: "warning" });
  }
  return { valid: true, flags };
}
