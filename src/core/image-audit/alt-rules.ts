import type { ImageIssueCode } from "./types.ts";

export interface ImageAltIssue {
  code: ImageIssueCode;
  label: string;
  description: string;
  severity: "high" | "medium" | "low" | "info";
}

/**
 * Determines whether an image is decorative per WCAG 2.1 / HTML semantics
 * (explicit empty `alt=""`, `role="presentation"|"none"`, or `aria-hidden="true"`).
 */
export function isDecorativeImageAttributes(
  alt: string | null,
  role: string | null,
  ariaHidden: string | null
): boolean {
  if (alt === "") return true;
  const normalizedRole = (role ?? "").trim().toLowerCase();
  if (normalizedRole === "presentation" || normalizedRole === "none") return true;
  if ((ariaHidden ?? "").trim().toLowerCase() === "true") return true;
  return false;
}

/**
 * Evaluates whether a non-decorative image is missing its required `alt` attribute.
 * Shared between the site image crawler and the client-side Quick On-Page Audit.
 */
export function evaluateImageAltAttribute(
  currentAlt: string | null,
  isDecorative: boolean
): { missingAlt: boolean; decorative: boolean; issue: ImageAltIssue | null } {
  if (currentAlt === null && !isDecorative) {
    return {
      missingAlt: true,
      decorative: false,
      issue: {
        code: "missing-alt",
        label: "Missing Alt Attribute",
        description: "Image tag lacks an alt attribute, failing WCAG 2.1 AA accessibility guidelines.",
        severity: "high",
      },
    };
  }
  return {
    missingAlt: false,
    decorative: isDecorative,
    issue: null,
  };
}
