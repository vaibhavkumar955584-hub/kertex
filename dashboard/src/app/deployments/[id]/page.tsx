"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Clock, Copy, ExternalLink, RotateCcw, XCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { DeploymentCompareCard } from "@/components/DeploymentCompareCard";
import { ErrorExplainerCard } from "@/components/ErrorExplainerCard";
import { LaunchReportCard } from "@/components/LaunchReportCard";
import { LogViewer } from "@/components/LogViewer";
import { PreDeployWarningsCard } from "@/components/PreDeployWarningsCard";
import { ReadinessScoreCard } from "@/components/ReadinessScoreCard";
import { StatusBadge } from "@/components/StatusBadge";
import { apiClient } from "@/lib/api-client";
import { buildLaunchReport } from "@/lib/launch-report";
import { compareDeployments, computeReadinessScore } from "@/lib/readiness";
import type { Deployment, QuickFixAction } from "@/lib/types";

export default function DeploymentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [lastReadyDeployment, setLastReadyDeployment] = useState<Deployment | null>(null);
  const [loading, setLoading] = useState(true);
  const [highlightedLine, setHighlightedLine] = useState<number | null>(null);
  const [actionBusy, setActionBusy] = useState<"cancel" | "rollback" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const normalizeSettingKey = (raw: string): QuickFixAction["settingKey"] | null => {
    const k = raw.trim();
    if (k === "outputDir" || k === "output_dir") return "outputDir";
    if (k === "rootDir" || k === "root_dir") return "rootDir";
    if (k === "buildCommand" || k === "build_cmd" || k === "buildCmd") return "buildCommand";
    if (k === "nodeVersion" || k === "node_version") return "nodeVersion";
    return null;
  };

  useEffect(() => {
    let mounted = true;
    apiClient
      .getDeployment(params.id)
      .then(async (d) => {
        if (!mounted) return;
        setDeployment(d);
        if (d) {
          try {
            const history = await apiClient.listDeployments(d.projectId);
            if (!mounted) return;
            const priorReady =
              history.find((item) => item.id !== d.id && item.status === "READY") ?? null;
            setLastReadyDeployment(priorReady);
          } catch {
            if (mounted) setLastReadyDeployment(null);
          }
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [params.id]);

  const readiness = useMemo(
    () =>
      deployment
        ? computeReadinessScore(deployment.warnings, deployment.diagnosis, true)
        : null,
    [deployment],
  );

  const comparison = useMemo(
    () => (deployment ? compareDeployments(deployment, lastReadyDeployment) : null),
    [deployment, lastReadyDeployment],
  );

  const launchReport = useMemo(
    () => (deployment ? buildLaunchReport(deployment) : null),
    [deployment],
  );

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const handleCancel = async () => {
    if (!deployment) return;
    setActionBusy("cancel");
    setErrorBanner(null);
    try {
      const updated = await apiClient.cancelDeployment(deployment.id);
      setDeployment(updated);
      showToast("Deployment cancelled.");
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to cancel deployment.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleRollback = async () => {
    if (!deployment) return;
    setActionBusy("rollback");
    setErrorBanner(null);
    try {
      const updated = await apiClient.rollbackDeployment(deployment.id);
      setDeployment(updated);
      showToast("Rolled back live URL and pinned this deployment.");
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Failed to rollback deployment.");
    } finally {
      setActionBusy(null);
    }
  };

  const handleApplyQuickFix = async (action: QuickFixAction, redeploy = false) => {
    if (!deployment) return;
    setErrorBanner(null);
    const normalizedKey = normalizeSettingKey(action.settingKey);
    if (!normalizedKey) {
      const msg = `Unsupported quick-fix setting: "${action.settingKey}".`;
      setErrorBanner(msg);
      throw new Error(msg);
    }
    try {
      await apiClient.updateProject(deployment.projectId, {
        [normalizedKey]: action.suggestedValue,
      });
      setDeployment((prev) =>
        prev ? { ...prev, [normalizedKey]: action.suggestedValue } : prev,
      );
      if (redeploy) {
        const next = await apiClient.triggerRedeploy(deployment.projectId);
        router.push(`/deployments/${next.id}`);
        return;
      }
      showToast(`Updated ${normalizedKey} to "${action.suggestedValue}". Redeploy to verify.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to apply quick fix.";
      setErrorBanner(msg);
      throw err;
    }
  };

  const canCancel =
    deployment?.status === "QUEUED" ||
    deployment?.status === "BUILDING" ||
    deployment?.status === "PUBLISHING";
  const canRollback = deployment?.status === "READY" && !deployment.isLive;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="projects" />

      {deployment && (
        <div className="border-b border-border bg-surface">
          <div className="mx-auto flex max-w-[1200px] items-center gap-6 overflow-x-auto px-4 md:px-6">
            <Link
              href={`/projects/${deployment.projectId}`}
              className="whitespace-nowrap border-b-2 border-transparent py-3 text-sm font-medium text-fg-muted hover:text-fg"
            >
              Overview
            </Link>
            <Link
              href={`/deployments/${deployment.id}`}
              className="whitespace-nowrap border-b-2 border-accent py-3 text-sm font-medium text-fg"
            >
              Deployment {deployment.id}
            </Link>
            <Link
              href={`/projects/${deployment.projectId}/settings`}
              className="whitespace-nowrap border-b-2 border-transparent py-3 text-sm font-medium text-fg-muted hover:text-fg"
            >
              Settings
            </Link>
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        {loading ? (
          <div className="flex flex-col gap-4">
            <div className="h-24 animate-pulse rounded border border-border bg-surface" />
            <div className="h-96 animate-pulse rounded border border-border bg-surface" />
          </div>
        ) : !deployment ? (
          <div className="rounded border border-border bg-surface p-8 text-center">
            <h1 className="text-lg font-semibold text-fg">Deployment not found</h1>
            <Link href="/projects" className="mt-3 inline-block text-sm text-accent hover:underline">
              Back to projects
            </Link>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="font-mono text-2xl font-semibold text-fg">
                    {deployment.id}
                  </h1>
                  <StatusBadge status={deployment.status} />
                  {deployment.isPinned && (
                    <span className="rounded-sm border border-border bg-building-soft px-2 py-0.5 text-xs font-medium text-building-soft-fg">
                      Pinned
                    </span>
                  )}
                </div>
                <p className="mt-1 truncate font-mono text-xs text-fg-muted">
                  {deployment.projectSlug} · {deployment.branch} · {deployment.commitSha} ·{" "}
                  {deployment.createdAt}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {canCancel && (
                  <button
                    type="button"
                    onClick={handleCancel}
                    disabled={actionBusy !== null}
                    className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-3.5 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-60"
                  >
                    <XCircle className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                    <span>{actionBusy === "cancel" ? "Cancelling..." : "Cancel"}</span>
                  </button>
                )}
                {canRollback && (
                  <button
                    type="button"
                    onClick={handleRollback}
                    disabled={actionBusy !== null}
                    className="inline-flex h-9 items-center gap-1.5 rounded bg-failed px-3.5 text-sm font-medium text-white hover:opacity-90 disabled:opacity-60"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>{actionBusy === "rollback" ? "Rolling back..." : "Rollback to this"}</span>
                  </button>
                )}
              </div>
            </div>

            {toast && (
              <div
                role="status"
                className="rounded border border-border bg-ready-soft px-4 py-2.5 text-sm font-medium text-ready-soft-fg"
              >
                {toast}
              </div>
            )}

            {errorBanner && (
              <div
                role="alert"
                className="rounded border border-failed bg-failed-soft px-4 py-2.5 text-sm font-medium text-failed-soft-fg"
              >
                {errorBanner}
              </div>
            )}

            {/* Live Link Banner when READY */}
            {deployment.status === "READY" && (() => {
              const targetHref =
                deployment.liveUrl && !deployment.liveUrl.endsWith(".kertex.app")
                  ? deployment.liveUrl
                  : `/sites/${deployment.projectSlug}`;
              const displayUrl =
                targetHref.startsWith("http")
                  ? targetHref
                  : typeof window !== "undefined"
                    ? `${window.location.origin}${targetHref}`
                    : targetHref;
              const isExternal = targetHref.startsWith("http");

              return (
                <section className="flex flex-col justify-between gap-3 rounded border border-ready bg-ready-soft p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ready" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ready-soft-fg">
                        Deployment is Ready
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-ready-soft-fg">
                        {displayUrl}
                      </p>
                      <p className="mt-1 text-[11px] text-ready-soft-fg/80">
                        {isExternal
                          ? "Published via self-hosted VPS Docker worker and Caddy."
                          : "Shareable deployment report is live. Static bundle hosting runs on a self-hosted VPS Docker worker (infra/docker-compose.yml)."}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(displayUrl);
                        showToast(`Copied ${displayUrl}`);
                      }}
                      className="inline-flex h-9 items-center gap-1.5 rounded border border-ready bg-surface px-3 text-xs font-medium text-fg hover:bg-surface-muted"
                    >
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy link</span>
                    </button>
                    {isExternal ? (
                      <a
                        href={targetHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded bg-ready px-3.5 text-xs font-medium text-white hover:opacity-90"
                      >
                        <span>Visit</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <a
                        href={targetHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center gap-1.5 rounded bg-ready px-3.5 text-xs font-medium text-white hover:opacity-90"
                      >
                        <span>Visit</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </section>
              );
            })()}

            {/* Timeline */}
            <section
              aria-label="Deployment timeline"
              className="rounded border border-border bg-surface p-4"
            >
              <ol className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {deployment.stages.map((stage) => {
                  const isFailed = stage.state === "failed";
                  const isDone = stage.state === "completed";
                  const isActive = stage.state === "active";

                  return (
                    <li
                      key={stage.name}
                      className={`flex flex-col gap-1 rounded border p-3 ${
                        isFailed
                          ? "border-failed bg-failed-soft text-failed-soft-fg"
                          : isActive
                            ? "border-accent bg-accent-soft text-accent-soft-fg"
                            : "border-border bg-surface-muted text-fg"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{stage.name}</span>
                        {isDone && (
                          <CheckCircle2 className="h-4 w-4 text-ready" aria-hidden="true" />
                        )}
                        {isFailed && (
                          <XCircle className="h-4 w-4 text-failed" aria-hidden="true" />
                        )}
                        {isActive && (
                          <Clock className="h-4 w-4 text-accent" aria-hidden="true" />
                        )}
                      </div>
                      <span className="font-mono text-xs tabular-nums text-fg-muted">
                        {stage.startedAt
                          ? `${stage.startedAt}${stage.duration ? ` · ${stage.duration}` : ""}`
                          : "Pending"}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </section>

            {/* Plain-Language Error Explainer Card */}
            {deployment.status === "FAILED" && deployment.diagnosis && (
              <ErrorExplainerCard
                deployment={deployment}
                onJumpToLine={(line) => setHighlightedLine(line)}
                onApplyQuickFix={handleApplyQuickFix}
              />
            )}

            {/* Launch Gate Report */}
            {launchReport && <LaunchReportCard report={launchReport} />}

            {/* Deploy Readiness Score Card */}
            {readiness && <ReadinessScoreCard readiness={readiness} />}

            {/* Compare vs Last Green Deploy (when failed) */}
            {deployment.status === "FAILED" && comparison && (
              <DeploymentCompareCard
                comparison={comparison}
                currentCommitSha={deployment.commitSha}
              />
            )}

            {/* Pre-Deploy Warnings */}
            {deployment.warnings.length > 0 && (
              <PreDeployWarningsCard warnings={deployment.warnings} />
            )}

            {/* Build Logs */}
            <LogViewer logs={deployment.logs} highlightedLine={highlightedLine} />
          </>
        )}
      </main>
    </div>
  );
}
