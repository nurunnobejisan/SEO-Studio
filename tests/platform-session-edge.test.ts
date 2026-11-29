import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSessionToken,
  verifySessionToken,
} from "@/lib/platform/session";

const SECRET = "edge-session-secret-0123456789abcdef";

/**
 * Edge Web Crypto rejects ArrayBuffers allocated in the middleware realm with
 * "3rd argument is not instance of ArrayBuffer". Node's crypto accepts them,
 * so this stub reproduces the Edge contract: only Uint8Array views are valid
 * BufferSource values. The pre-fix implementation passed ArrayBuffers and
 * therefore silently rejected every signed session in middleware.
 */
function installEdgeLikeCrypto() {
  const realVerify = globalThis.crypto.subtle.verify.bind(globalThis.crypto.subtle);
  const spy = vi.spyOn(globalThis.crypto.subtle, "verify").mockImplementation(
    async (algorithm, key, signature, data) => {
      for (const value of [signature, data]) {
        if (value instanceof ArrayBuffer) {
          throw new TypeError("Failed to execute 'verify': not instance of ArrayBuffer, Buffer, TypedArray, or DataView.");
        }
      }
      return realVerify(algorithm, key, signature, data);
    },
  );
  return spy;
}

describe("signed platform sessions in Edge middleware", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.stubEnv("PLATFORM_SESSION_SECRET", SECRET);
  });

  it("verifies a signed token when Web Crypto only accepts Uint8Array views", async () => {
    vi.stubEnv("PLATFORM_SESSION_SECRET", SECRET);
    const spy = installEdgeLikeCrypto();
    const token = await createSessionToken({ id: "operator", role: "admin" });
    await expect(verifySessionToken(token)).resolves.toEqual({
      id: "operator",
      role: "admin",
    });
    for (const call of spy.mock.calls) {
      expect(call[2]).toBeInstanceOf(Uint8Array);
      expect(call[3]).toBeInstanceOf(Uint8Array);
    }
  });
});
