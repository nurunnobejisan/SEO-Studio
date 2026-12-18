export type UrlValidationResult =
  | { ok: true; normalizedUrl: string; hostname: string }
  | { ok: false; reason: string };

export function isBlockedAuditHost(rawHost: string): boolean {
  const h = rawHost.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!h) return true;

  if (
    h === "localhost" ||
    h.endsWith(".localhost") ||
    h === "0.0.0.0" ||
    h === "::1" ||
    h === "::" ||
    h === "metadata.google.internal" ||
    h.endsWith(".local") ||
    h.endsWith(".internal") ||
    h.endsWith(".home.arpa")
  ) {
    return true;
  }

  // Must contain a valid TLD dot unless IPv6
  if (!h.includes(".") && !h.includes(":")) {
    return true;
  }

  // IPv6 private / loopback / link-local / IPv4-mapped
  if (
    h.startsWith("fc") ||
    h.startsWith("fd") ||
    h.startsWith("fe80:") ||
    h.startsWith("::ffff:127.") ||
    h.startsWith("::ffff:10.") ||
    h.startsWith("::ffff:192.168.") ||
    h.startsWith("::ffff:169.254.")
  ) {
    return true;
  }

  // IPv4 literal checks
  const ipv4Match = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
  }

  return false;
}

export function validatePublicAuditUrl(rawInput: string): UrlValidationResult {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) {
    return { ok: false, reason: "Please enter a website domain or URL (for example, https://example.com)." };
  }
  if (trimmed.length > 2048) {
    return { ok: false, reason: "URL exceeds the 2,048-character maximum length." };
  }
  if (/^(javascript|data|file|ftp|mailto|tel):/i.test(trimmed)) {
    return { ok: false, reason: "Only public http:// and https:// web URLs are supported." };
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return { ok: false, reason: "Invalid URL format. Check the domain name and try again." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, reason: "Only http:// and https:// protocols are permitted." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: "URLs containing embedded credentials are not allowed." };
  }

  if (isBlockedAuditHost(parsed.hostname)) {
    return {
      ok: false,
      reason: "Localhost, private network IPs, and internal domains cannot be crawled. Enter a public website URL.",
    };
  }

  const tld = parsed.hostname.split(".").pop() ?? "";
  if (!/^[a-z0-9-]{2,}$/i.test(tld)) {
    return { ok: false, reason: "Domain appears incomplete (missing a valid top-level domain such as .com or .org)." };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    hostname: parsed.hostname.replace(/^www\./i, ""),
  };
}

export function isDisallowedBinaryContentType(contentTypeHeader: string): boolean {
  const ct = contentTypeHeader.toLowerCase().split(";")[0]?.trim() ?? "";
  if (!ct) return false;
  if (
    ct.startsWith("image/") ||
    ct.startsWith("video/") ||
    ct.startsWith("audio/") ||
    ct.startsWith("font/") ||
    ct === "application/pdf" ||
    ct === "application/zip" ||
    ct === "application/octet-stream" ||
    ct === "application/gzip"
  ) {
    return true;
  }
  return false;
}
