import { AlertTriangle, Info, ShieldAlert } from "lucide-react";
import type { PreDeployWarning } from "@/lib/types";

export function PreDeployWarningsCard({
  warnings,
  title = "Pre-deploy warnings",
}: {
  warnings: PreDeployWarning[];
  title?: string;
}) {
  if (!warnings.length) {
    return (
      <section className="rounded border border-border bg-surface p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
          <span className="rounded-sm border border-border bg-ready-soft px-2 py-0.5 text-xs font-medium text-ready-soft-fg">
            Clean
          </span>
        </div>
        <p className="mt-1.5 text-sm text-fg-muted">
          No committed secrets, hardcoded localhost URLs, case mismatches, or missing lockfiles detected.
        </p>
      </section>
    );
  }

  return (
    <section className="overflow-hidden rounded border border-border bg-surface">
      <div className="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-building" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        </div>
        <span className="font-mono text-xs text-fg-muted">
          {warnings.length} {warnings.length === 1 ? "issue" : "issues"}
        </span>
      </div>
      <ul className="divide-y divide-border">
        {warnings.map((w, idx) => {
          const isCritical = w.severity === "CRITICAL";
          const isInfo = w.severity === "INFO";
          const Icon = isCritical ? ShieldAlert : isInfo ? Info : AlertTriangle;
          const badgeClass = isCritical
            ? "bg-failed-soft text-failed-soft-fg border-border"
            : isInfo
              ? "bg-queued-soft text-queued-soft-fg border-border"
              : "bg-building-soft text-building-soft-fg border-border";

          return (
            <li key={`${w.code}-${idx}`} className="flex items-start gap-3 px-4 py-3.5">
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isCritical ? "text-failed" : isInfo ? "text-fg-muted" : "text-building"
                }`}
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-fg">{w.title}</span>
                  <span className={`rounded-sm border px-1.5 py-0.5 text-[11px] font-medium ${badgeClass}`}>
                    {w.severity}
                  </span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-fg-muted">{w.detail}</p>
                {w.filePath && (
                  <p className="mt-1.5 font-mono text-xs text-fg-muted">{w.filePath}</p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
