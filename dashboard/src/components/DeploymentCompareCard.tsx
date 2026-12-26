import Link from "next/link";
import { AlertTriangle, ArrowRight, GitCompare } from "lucide-react";
import type { DeploymentComparison } from "@/lib/readiness";

export function DeploymentCompareCard({
  comparison,
  currentCommitSha,
}: {
  comparison: DeploymentComparison;
  currentCommitSha: string;
}) {
  return (
    <section
      aria-labelledby="compare-heading"
      className="overflow-hidden rounded border border-border bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted px-4 py-3">
        <div className="flex items-center gap-2">
          <GitCompare className="h-4 w-4 text-fg-muted" aria-hidden="true" />
          <h2 id="compare-heading" className="text-[15px] font-semibold text-fg">
            What changed since last green deploy
          </h2>
        </div>
        {comparison.hasBaseline && comparison.baselineId && (
          <Link
            href={`/deployments/${comparison.baselineId}`}
            className="font-mono text-xs text-accent hover:underline"
          >
            Baseline: {comparison.baselineId.slice(0, 8)}
          </Link>
        )}
      </div>

      <div className="flex flex-col gap-3 p-4">
        <p className="text-sm text-fg-muted">{comparison.summary}</p>

        {comparison.hasBaseline && (
          <>
            {comparison.commitChanged && comparison.baselineCommitSha && (
              <div className="flex flex-wrap items-center gap-2 rounded border border-border bg-bg px-3 py-2 font-mono text-xs">
                <span className="text-fg-muted">commit:</span>
                <span className="text-fg-muted line-through">
                  {comparison.baselineCommitSha.slice(0, 7)}
                </span>
                <ArrowRight className="h-3 w-3 text-fg-muted" aria-hidden="true" />
                <span className="font-medium text-fg">{currentCommitSha.slice(0, 7)}</span>
              </div>
            )}

            {comparison.configChanges.length > 0 && (
              <div className="overflow-hidden rounded border border-border">
                <div className="border-b border-border bg-surface-muted px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-fg-muted">
                  Config changes
                </div>
                <ul className="divide-y divide-border">
                  {comparison.configChanges.map((change) => (
                    <li
                      key={change.key}
                      className="flex flex-wrap items-center justify-between gap-2 bg-bg px-3 py-2 font-mono text-xs"
                    >
                      <span className="text-fg-muted">{change.key}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-fg-muted line-through">{change.before}</span>
                        <ArrowRight className="h-3 w-3 text-fg-muted" aria-hidden="true" />
                        <span className="font-medium text-fg">{change.after}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {comparison.newWarnings.length > 0 && (
              <div className="overflow-hidden rounded border border-border">
                <div className="border-b border-border bg-building-soft px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-building-soft-fg">
                  New warnings ({comparison.newWarnings.length})
                </div>
                <ul className="divide-y divide-border">
                  {comparison.newWarnings.map((w, idx) => (
                    <li
                      key={`${w.code}-${idx}`}
                      className="flex items-start gap-2 bg-bg px-3 py-2 text-xs"
                    >
                      <AlertTriangle
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-building"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <span className="font-medium text-fg">{w.title}</span>
                        {w.filePath && (
                          <span className="ml-2 font-mono text-fg-muted">{w.filePath}</span>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
