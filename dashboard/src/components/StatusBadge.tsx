import type { DeploymentStatus } from "@/lib/types";

const STATUS_CONFIG: Record<
  DeploymentStatus,
  { label: string; dotClass: string; badgeClass: string }
> = {
  READY: {
    label: "Ready",
    dotClass: "bg-ready",
    badgeClass: "bg-ready-soft text-ready-soft-fg border-border",
  },
  BUILDING: {
    label: "Building",
    dotClass: "bg-building",
    badgeClass: "bg-building-soft text-building-soft-fg border-border",
  },
  PUBLISHING: {
    label: "Publishing",
    dotClass: "bg-building",
    badgeClass: "bg-building-soft text-building-soft-fg border-border",
  },
  QUEUED: {
    label: "Queued",
    dotClass: "bg-queued",
    badgeClass: "bg-queued-soft text-queued-soft-fg border-border",
  },
  FAILED: {
    label: "Failed",
    dotClass: "bg-failed",
    badgeClass: "bg-failed-soft text-failed-soft-fg border-border",
  },
  CANCELLED: {
    label: "Cancelled",
    dotClass: "bg-queued",
    badgeClass: "bg-queued-soft text-queued-soft-fg border-border",
  },
  TIMED_OUT: {
    label: "Timed out",
    dotClass: "bg-failed",
    badgeClass: "bg-failed-soft text-failed-soft-fg border-border",
  },
};

export function StatusBadge({ status }: { status: DeploymentStatus }) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.QUEUED;
  return (
    <span
      role="status"
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium ${cfg.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dotClass}`} aria-hidden="true" />
      <span>{cfg.label}</span>
    </span>
  );
}
