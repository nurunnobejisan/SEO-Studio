/**
 * Non-default operator gates for legacy third-party integrations.
 *
 * Self-hosted acceptance requires Google Workspace / Search Console code to
 * stay inert in a zero-env deployment. Credentials alone are not an opt-in: an
 * operator must also set the explicit flag below. No UI or docs change is
 * needed — the existing `isGoogleConfigured()` checks resolve to false unless
 * the flag is present.
 */

export const ALLOW_GOOGLE_WORKSPACE_ENV = "ALLOW_GOOGLE_WORKSPACE_INTEGRATIONS";

export function isLegacyGoogleIntegrationEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const value = env[ALLOW_GOOGLE_WORKSPACE_ENV]?.trim().toLowerCase() ?? "";
  return value === "1" || value === "true" || value === "yes";
}
