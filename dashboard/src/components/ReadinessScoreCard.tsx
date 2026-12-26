import { CheckCircle2, ShieldCheck } from "lucide-react";
import type { ReadinessGrade, ReadinessScore } from "@/lib/readiness";

const GRADE_STYLES: Record<ReadinessGrade, { badge: string; bar: string }> = {
  A: { badge: "bg-ready-soft text-ready-soft-fg border-border", bar: "bg-ready" },
  B: { badge: "bg-ready-soft text-ready-soft-fg border-border", bar: "bg-ready" },
  C: { badge: "bg-building-soft text-building-soft-fg border-border", bar: "bg-building" },
  D: { badge: "bg-building-soft text-building-soft-fg border-border", bar: "bg-building" },
  F: { badge: "bg-failed-soft text-failed-soft-fg border-border", bar: "bg-failed" },
};

export function ReadinessScoreCard({ readiness }: { readiness: ReadinessScore }) {
  const style = GRADE_STYLES[readiness.grade];

  return (
    <section
      aria-labelledby="readiness-heading"
      className="overflow-hidden rounded border border-border bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-fg-muted" aria-hidden="true" />
          <h2 id="readiness-heading" className="text-[15px] font-semibold text-fg">
            Deploy readiness
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-sm font-semibold tabular-nums text-fg">
            {readiness.score}/100
          </span>
          <span
            className={`inline-flex h-6 min-w-[24px] items-center justify-center rounded-sm border px-1.5 font-mono text-xs font-semibold ${style.badge}`}
          >
            {readiness.grade}
          </span>
        </div>
      </div>

      {/* Thin progress bar */}
      <div className="h-1 w-full bg-surface-muted" aria-hidden="true">
        <div
          className={`h-full transition-all duration-300 ${style.bar}`}
          style={{ width: `${readiness.score}%` }}
        />
      </div>

      {readiness.deductions.length === 0 ? (
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-ready" aria-hidden="true" />
            <span className="text-sm font-medium text-fg">
              100/100 — Ready to ship
            </span>
          </div>
          <span className="text-xs text-fg-muted">No readiness deductions</span>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {readiness.deductions.map((d, idx) => (
            <li
              key={`${d.code}-${idx}`}
              className="flex items-start justify-between gap-4 px-4 py-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-medium text-fg">{d.reason}</span>
                  <span className="rounded-sm border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
                    {d.code}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-fg-muted">{d.fixHint}</p>
              </div>
              <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-failed">
                -{d.pointsLost} pts
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
