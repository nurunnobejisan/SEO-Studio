import { AlertTriangle } from "lucide-react";

/**
 * Audit crawlers record failed URLs in `summary.unresolvedErrors` as
 * `"<url> (HTTP 403)"`. Show them explicitly instead of an empty results table.
 */
export function UnresolvedPagesAlert({
  errors,
  kind = "pages",
}: {
  errors: string[];
  kind?: string;
}) {
  if (errors.length === 0) return null;
  return (
    <div
      role="status"
      className="rounded-lg border border-warning/30 bg-warning-soft p-4 text-warning-fg"
      data-testid="unresolved-pages-alert"
    >
      <div className="flex items-center gap-2 text-body font-semibold">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        {errors.length} {kind} could not be audited
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-caption">
        {errors.map((error, index) => (
          <li key={`${error}-${index}`}>{error}</li>
        ))}
      </ul>
      <p className="mt-2 text-caption opacity-80">
        These URLs are not counted as clean. Whitelist the crawler or check the URL directly, then run the audit again.
      </p>
    </div>
  );
}
