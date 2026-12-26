"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ExternalLink, GitBranch, Pin, RotateCw, Settings } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { TiltCard3D } from "@/components/TiltCard3D";
import { apiClient } from "@/lib/api-client";
import type { Deployment, Project } from "@/lib/types";

export default function ProjectOverviewPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [redeploying, setRedeploying] = useState(false);

  useEffect(() => {
    let mounted = true;
    const id = params.id;
    Promise.all([apiClient.getProject(id), apiClient.listDeployments(id)])
      .then(([proj, deps]) => {
        if (!mounted) return;
        setProject(proj);
        setDeployments(deps);
      })
      .catch((err) => {
        if (mounted) {
          setLoadError(err instanceof Error ? err.message : "Failed to load project.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [params.id]);

  const handleRedeploy = async () => {
    if (!project || redeploying) return;
    setRedeploying(true);
    try {
      const next = await apiClient.triggerRedeploy(project.id);
      router.push(`/deployments/${next.id}`);
    } finally {
      setRedeploying(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="projects" />

      {project && (
        <div className="border-b border-border bg-surface">
          <div className="mx-auto flex max-w-[1200px] items-center gap-6 overflow-x-auto px-4 md:px-6">
            <Link
              href={`/projects/${project.id}`}
              className="whitespace-nowrap border-b-2 border-accent py-3 text-sm font-medium text-fg"
            >
              Overview
            </Link>
            {project.latestDeploymentId && (
              <Link
                href={`/deployments/${project.latestDeploymentId}`}
                className="whitespace-nowrap border-b-2 border-transparent py-3 text-sm font-medium text-fg-muted hover:text-fg"
              >
                Latest deployment
              </Link>
            )}
            <Link
              href={`/projects/${project.id}/settings`}
              className="whitespace-nowrap border-b-2 border-transparent py-3 text-sm font-medium text-fg-muted hover:text-fg"
            >
              Settings
            </Link>
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        {loading ? (
          <div className="h-48 animate-pulse rounded border border-border bg-surface" />
        ) : loadError ? (
          <div role="alert" className="rounded border border-failed bg-failed-soft p-8 text-center">
            <h1 className="text-lg font-semibold text-failed-soft-fg">Could not load project</h1>
            <p className="mt-1 text-sm text-failed-soft-fg">{loadError}</p>
            <Link href="/projects" className="mt-3 inline-block text-sm text-accent hover:underline">
              Back to projects
            </Link>
          </div>
        ) : !project ? (
          <div className="rounded border border-border bg-surface p-8 text-center">
            <h1 className="text-lg font-semibold text-fg">Project not found</h1>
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
                  <h1 className="text-2xl font-semibold tracking-tight text-fg">
                    {project.slug}
                  </h1>
                  <StatusBadge status={project.latestStatus} />
                </div>
                <p className="mt-1 truncate font-mono text-xs text-fg-muted">
                  {project.repoFullName} · {project.defaultBranch} · {project.framework}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href={`/projects/${project.id}/settings`}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-3.5 text-sm font-medium text-fg hover:bg-surface-muted"
                >
                  <Settings className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                  <span>Settings</span>
                </Link>
                <button
                  type="button"
                  onClick={handleRedeploy}
                  disabled={redeploying}
                  className="inline-flex h-9 items-center gap-1.5 rounded bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60"
                >
                  <RotateCw className={`h-4 w-4 ${redeploying ? "animate-spin" : ""}`} aria-hidden="true" />
                  <span>{redeploying ? "Redeploying..." : "Redeploy"}</span>
                </button>
              </div>
            </div>

            {/* Live URL Summary Card */}
            <TiltCard3D
              maxTilt={2.5}
              spotlightTint={project.latestStatus === "FAILED" ? "failed" : "ready"}
              className="rounded border border-border bg-surface p-5"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="md:col-span-2">
                  <p className="text-xs font-medium text-fg-muted">Shareable URL</p>
                  {(() => {
                    const href =
                      project.liveUrl && !project.liveUrl.endsWith(".kertex.app")
                        ? project.liveUrl
                        : `/sites/${project.slug}`;
                    const isExternal = href.startsWith("http");
                    return isExternal ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1.5 font-mono text-sm text-accent hover:underline"
                      >
                        <span>{href}</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1.5 font-mono text-sm text-accent hover:underline"
                      >
                        <span>{href}</span>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    );
                  })()}
                  {project.pinnedDeploymentId && (
                    <p className="mt-2 inline-flex items-center gap-1.5 rounded-sm border border-border bg-building-soft px-2 py-0.5 text-xs font-medium text-building-soft-fg">
                      <Pin className="h-3 w-3" aria-hidden="true" />
                      <span>Pinned to {project.pinnedDeploymentId} (auto-publish paused)</span>
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1 border-t border-border pt-3 text-xs md:border-l md:border-t-0 md:pl-5 md:pt-0">
                  <div className="flex justify-between">
                    <span className="text-fg-muted">Build cmd</span>
                    <span className="font-mono text-fg">{project.buildCommand || "(none)"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fg-muted">Output dir</span>
                    <span className="font-mono text-fg">{project.outputDir}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fg-muted">Node version</span>
                    <span className="font-mono text-fg">{project.nodeVersion}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fg-muted">Auto-deploy</span>
                    <span className="font-medium text-fg">{project.autoDeploy ? "On" : "Off"}</span>
                  </div>
                </div>
              </div>
            </TiltCard3D>

            {/* Deployment History Table */}
            <section className="overflow-hidden rounded border border-border bg-surface">
              <div className="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
                <h2 className="text-[15px] font-semibold text-fg">Deployment history</h2>
                <span className="font-mono text-xs text-fg-muted">
                  {deployments.length} total
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs font-medium text-fg-muted">
                      <th className="px-4 py-2.5">Deployment</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Branch / Commit</th>
                      <th className="px-4 py-2.5">Trigger</th>
                      <th className="px-4 py-2.5">Duration</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {deployments.map((d) => (
                      <tr key={d.id} className="hover:bg-surface-muted">
                        <td className="px-4 py-3">
                          <Link
                            href={`/deployments/${d.id}`}
                            className="font-mono text-xs font-medium text-fg hover:text-accent"
                          >
                            {d.id}
                          </Link>
                          <div className="mt-0.5 text-xs text-fg-muted">{d.createdAt}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <StatusBadge status={d.status} />
                            {d.isLive && (
                              <span className="rounded-sm border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[11px] text-fg-muted">
                                Live
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5 font-mono text-xs text-fg">
                            <GitBranch className="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />
                            <span>{d.branch}</span>
                            <span className="text-fg-muted">· {d.commitSha}</span>
                          </div>
                          <div className="mt-0.5 max-w-[280px] truncate text-xs text-fg-muted">
                            {d.commitMessage}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-fg-muted">
                          {d.triggeredBy}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-fg-muted">
                          {d.durationSeconds ? `${d.durationSeconds}s` : "—"}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link
                            href={`/deployments/${d.id}`}
                            className="text-xs font-medium text-accent hover:underline"
                          >
                            {d.status === "FAILED" ? "Inspect failure" : "Details"}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
