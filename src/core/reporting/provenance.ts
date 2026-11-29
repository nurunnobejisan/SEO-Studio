/**
 * One provenance legend for all four audit export formats (issue #27).
 *
 * The writers call this instead of each inventing its own wording, so a reader
 * sees the same definitions in HTML, PDF, CSV and PPTX. All text is ASCII so it
 * can also be drawn with the PDF writer's built-in Helvetica fonts.
 */

export type ProvenanceLabel = "measured" | "estimated" | "unavailable" | "simulated";

export const PROVENANCE_LEGEND: Record<ProvenanceLabel, string> = {
  measured: "copied from the live page or a connected data provider",
  estimated: "documented heuristic over measured inputs, not a measurement",
  unavailable: "no data source connected; never replaced with a guessed number",
  simulated: "synthetic demo data enabled via ALLOW_SIMULATED_DATA=1",
};

export const PROVENANCE_LEGEND_LINE =
  `Provenance legend - measured: ${PROVENANCE_LEGEND.measured}; ` +
  `estimated: ${PROVENANCE_LEGEND.estimated}; ` +
  `unavailable: ${PROVENANCE_LEGEND.unavailable}; ` +
  `simulated: ${PROVENANCE_LEGEND.simulated}.`;

export const SIMULATED_WARNING =
  "WARNING: simulated demo data was enabled for this report (ALLOW_SIMULATED_DATA=1).";
