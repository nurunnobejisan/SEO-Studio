export type ExecutionMode = "analysis" | "assisted" | "controlled";

export interface AgentFinding {
  id: string;
  risk: "low" | "medium" | "high";
  target: string;
  before: string;
  after: string;
}

export interface AgentActionPlan {
  findingId: string;
  mode: ExecutionMode;
  requiresApproval: boolean;
  canAutoExecute: boolean;
  preview: {
    target: string;
    before: string;
    after: string;
  };
  rollbackPayload: {
    target: string;
    restoreValue: string;
  };
}

export function planAutonomousActions(
  findings: AgentFinding[],
  mode: ExecutionMode,
  maxAutoActions = 3
): AgentActionPlan[] {
  let autoCount = 0;

  return findings.map((f) => {
    const isLowRisk = f.risk === "low";
    const canAutoExecute =
      mode === "controlled" && isLowRisk && autoCount < maxAutoActions;
    if (canAutoExecute) {
      autoCount += 1;
    }

    return {
      findingId: f.id,
      mode,
      requiresApproval: !canAutoExecute,
      canAutoExecute,
      preview: {
        target: f.target,
        before: f.before,
        after: f.after,
      },
      rollbackPayload: {
        target: f.target,
        restoreValue: f.before,
      },
    };
  });
}
