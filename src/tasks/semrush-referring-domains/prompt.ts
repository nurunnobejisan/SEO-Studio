export function buildReferringDomainsPrompt() {
  return {
    system: "No LLM prompt is used. This task deterministically converts Semrush Referring Domains exports.",
    prompt: "Deterministic conversion only.",
  };
}
