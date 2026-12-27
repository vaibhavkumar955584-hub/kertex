import { AlertTriangle, CheckCircle2, Clock, ShieldAlert, XCircle } from "lucide-react";
import type { LaunchReport, LaunchStepStatus } from "@/lib/launch-report";

const STATUS_META: Record<
  LaunchStepStatus,
  { label: string; badgeClass: string; Icon: typeof CheckCircle2; iconClass: string }
> = {
  PASS: {
    label: "Pass",
    badgeClass: "bg-ready-soft text-ready-soft-fg border-border",
    Icon: CheckCircle2,
    iconClass: "text-ready",
  },
  WARN: {
    label: "Warn",
    badgeClass: "bg-building-soft text-building-soft-fg border-border",
    Icon: AlertTriangle,
    iconClass: "text-building",
  },
  BLOCK: {
    label: "Blocked",
    badgeClass: "bg-failed-soft text-failed-soft-fg border-border",
    Icon: XCircle,
    iconClass: "text-failed",
  },
  PENDING: {
    label: "Pending",
    badgeClass: "bg-queued-soft text-queued-soft-fg border-border",
    Icon: Clock,
    iconClass: "text-fg-muted",
  },
};

export function LaunchReportCard({ report }: { report: LaunchReport }) {
  const overallBadge =
    report.overall === "BLOCKED"
      ? "bg-failed-soft text-failed-soft-fg border-border"
      : report.overall === "PROMOTED"
        ? "bg-ready-soft text-ready-soft-fg border-border"
        : report.overall === "IN_PROGRESS"
          ? "bg-accent-soft text-accent-soft-fg border-border"
          : "bg-building-soft text-building-soft-fg border-border";

  const overallLabel =
    report.overall === "BLOCKED"
      ? "Blocked"
      : report.overall === "PROMOTED"
        ? "Promoted"
        : report.overall === "IN_PROGRESS"
          ? "In progress"
          : "Pending verification";

  return (
    <section
      aria-labelledby="launch-report-heading"
      className="overflow-hidden rounded border border-border bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-fg-muted" aria-hidden="true" />
          <h2 id="launch-report-heading" className="text-[15px] font-semibold text-fg">
            Launch gate report
          </h2>
        </div>
        <span className={`rounded-sm border px-2 py-0.5 text-xs font-medium ${overallBadge}`}>
          {overallLabel}
        </span>
      </div>

      <p className="border-b border-border bg-bg px-4 py-2.5 text-xs text-fg-muted">
        {report.summary}
      </p>

      <ol className="divide-y divide-border">
        {report.steps.map((step, idx) => {
          const meta = STATUS_META[step.status];
          const Icon = meta.Icon;
          return (
            <li
              key={step.key}
              className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${meta.iconClass}`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-fg-muted">
                      0{idx + 1}
                    </span>
                    <span className="text-sm font-medium text-fg">{step.label}</span>
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">
                    {step.reason}
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex w-fit shrink-0 items-center rounded-sm border px-2 py-0.5 text-xs font-medium ${meta.badgeClass}`}
              >
                {meta.label}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
