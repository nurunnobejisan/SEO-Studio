/**
 * Hermetic DNS for unit tests.
 *
 * src/lib/security/egress.ts resolves every outbound hostname (SSRF guard).
 * Without this, any test that touches a fetch path through assertEgressAllowed
 * depends on the machine's live DNS and fails offline, in sandboxes, or on a
 * flaky resolver ("Could not resolve hostname: example.com").
 *
 * Reserved test names (RFC 2606 / RFC 6761) resolve to fixed addresses here:
 *   - example.com / example.net / example.org (+ subdomains), *.example, *.test
 *       → 93.184.215.14 (public)
 *   - *.private.test → 10.0.0.5, *.loopback.test → 127.0.0.1
 *       (lets tests exercise DNS-rebinding protection deterministically)
 * Any other hostname falls through to the real resolver, unchanged.
 */
import { vi } from "vitest";

const PUBLIC_TEST_ADDRESS = "93.184.215.14";

type LookupEntry = { address: string; family: number };

export function resolveReservedTestHost(hostname: string): LookupEntry[] | null {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (host.endsWith(".private.test")) return [{ address: "10.0.0.5", family: 4 }];
  if (host.endsWith(".loopback.test")) return [{ address: "127.0.0.1", family: 4 }];
  if (
    /(^|\.)example\.(com|net|org)$/.test(host) ||
    host.endsWith(".example") ||
    host.endsWith(".test")
  ) {
    return [{ address: PUBLIC_TEST_ADDRESS, family: 4 }];
  }
  return null;
}

vi.mock("node:dns/promises", async (importOriginal) => {
  type DnsModule = typeof import("node:dns/promises") & { default?: typeof import("node:dns/promises") };
  const actual = await importOriginal<DnsModule>();
  const realLookup = actual.default?.lookup ?? actual.lookup;

  // Plain function (not vi.fn) so vi.restoreAllMocks() in a test file cannot
  // strip the stub and silently re-enable live DNS.
  const lookup = (async (hostname: string, options?: unknown) => {
    const fixed = resolveReservedTestHost(hostname);
    if (fixed) {
      const wantsAll =
        typeof options === "object" && options !== null && (options as { all?: boolean }).all === true;
      return wantsAll ? fixed : fixed[0];
    }
    return (realLookup as (h: string, o?: unknown) => Promise<unknown>)(hostname, options);
  }) as typeof actual.lookup;

  const patchedDefault = { ...(actual.default ?? actual), lookup };
  return { ...actual, default: patchedDefault, lookup };
});
