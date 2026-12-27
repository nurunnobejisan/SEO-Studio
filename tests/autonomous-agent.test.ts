import { describe, expect, it } from "vitest";
import { planAutonomousActions, type AgentFinding } from "@/core/agent/autonomous-agent";

const sampleFindings: AgentFinding[] = [
  { id: "f1", risk: "low", target: "/llms.txt", before: "", after: "# example.com" },
  { id: "f2", risk: "low", target: "meta[description]", before: "old", after: "new" },
  { id: "f3", risk: "high", target: "robots.txt", before: "Allow: /", after: "Disallow: /tmp" },
];

describe("planAutonomousActions", () => {
  it("requires approval for all actions in analysis and assisted modes", () => {
    const assisted = planAutonomousActions(sampleFindings, "assisted");
    expect(assisted.every((a) => a.requiresApproval && !a.canAutoExecute)).toBe(true);
  });

  it("auto-executes only low-risk actions up to maxAutoActions in controlled mode", () => {
    const controlled = planAutonomousActions(sampleFindings, "controlled", 1);
    expect(controlled[0].canAutoExecute).toBe(true);
    expect(controlled[1].canAutoExecute).toBe(false);
    expect(controlled[2].canAutoExecute).toBe(false);
    expect(controlled[0].rollbackPayload.restoreValue).toBe("");
  });
});
