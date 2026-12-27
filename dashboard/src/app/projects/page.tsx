"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, GitBranch, Plus, Search } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { TiltCard3D } from "@/components/TiltCard3D";
import { apiClient, ApiError } from "@/lib/api-client";
import type { DeploymentStatus, Project } from "@/lib/types";

export default function ProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | DeploymentStatus>("ALL");

  useEffect(() => {
    let mounted = true;
    apiClient
      .listProjects()
      .then((data) => {
        if (mounted) setProjects(data);
      })
      .catch((err) => {
        if (!mounted) return;
        if (err instanceof ApiError && err.status === 401) {
          setAuthRequired(true);
        } else {
          setError(err instanceof Error ? err.message : "Failed to load projects.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== "ALL" && p.latestStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        p.slug.toLowerCase().includes(q) ||
        p.repoFullName.toLowerCase().includes(q) ||
        p.framework.toLowerCase().includes(q)
      );
    });
  }, [projects, query, statusFilter]);

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="projects" />

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-fg">Projects</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Manage your connected frontend repositories and deployment health.
            </p>
          </div>
          <Link
            href="/new"
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded bg-accent px-4 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>New project</span>
          </Link>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search projects by name, repo, or framework..."
              aria-label="Search projects"
              className="h-9 w-full rounded border border-border bg-surface pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | DeploymentStatus)}
            aria-label="Filter by status"
            className="h-9 rounded border border-border bg-surface px-3 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
          >
            <option value="ALL">All statuses</option>
            <option value="READY">Ready</option>
            <option value="BUILDING">Building</option>
            <option value="PUBLISHING">Publishing</option>
            <option value="QUEUED">Queued</option>
            <option value="FAILED">Failed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="TIMED_OUT">Timed out</option>
          </select>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-40 animate-pulse rounded border border-border bg-surface"
              />
            ))}
          </div>
        ) : authRequired ? (
          <div className="flex flex-col items-center gap-4 rounded border border-border bg-surface p-10 text-center">
            <div>
              <h2 className="text-lg font-semibold text-fg">Sign in to view your projects</h2>
              <p className="mt-1 max-w-md text-sm text-fg-muted">
                Projects are private to your account. Sign in with Google or GitHub to access your deployments, logs, and environment variables.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded bg-accent px-5 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Sign in
            </Link>
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 rounded border border-failed bg-failed-soft p-8 text-center"
          >
            <p className="text-base font-semibold text-failed-soft-fg">Could not load projects</p>
            <p className="text-sm text-failed-soft-fg">{error}</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded border border-border bg-surface p-12 text-center">
            <p className="text-base font-semibold text-fg">
              {projects.length === 0 ? "No projects yet" : "No matching projects"}
            </p>
            <p className="max-w-md text-sm text-fg-muted">
              {projects.length === 0
                ? "Connect any GitHub repository to run pre-deploy checks, deploy live, and get plain-language diagnostics when a build fails."
                : "Try a different search query or clear your status filter."}
            </p>
            <Link
              href="/new"
              className="mt-2 inline-flex h-9 items-center gap-1.5 rounded bg-accent px-4 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Import your first repository</span>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((project) => (
              <TiltCard3D
                key={project.id}
                maxTilt={3.5}
                spotlightTint={
                  project.latestStatus === "FAILED"
                    ? "failed"
                    : project.latestStatus === "READY"
                      ? "ready"
                      : "accent"
                }
                className="justify-between gap-4 rounded border border-border bg-surface p-5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/projects/${project.id}`}
                      className="block truncate text-base font-semibold text-fg transition-colors hover:text-accent"
                    >
                      {project.slug}
                    </Link>
                    <p className="mt-0.5 truncate font-mono text-xs text-fg-muted">
                      {project.repoFullName}
                    </p>
                  </div>
                  <StatusBadge status={project.latestStatus} />
                </div>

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
                      className="mt-4 inline-flex w-fit max-w-full items-center gap-1.5 font-mono text-xs text-accent hover:underline"
                    >
                      <span className="truncate">{href}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <a
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-4 inline-flex w-fit max-w-full items-center gap-1.5 font-mono text-xs text-accent hover:underline"
                    >
                      <span className="truncate">{href}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  );
                })()}

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-fg-muted">
                  <div className="flex items-center gap-2 font-mono">
                    <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{project.defaultBranch}</span>
                    <span>·</span>
                    <span>{project.latestCommitSha}</span>
                    <span>·</span>
                    <span>{project.updatedAt}</span>
                  </div>

                  {project.latestStatus === "FAILED" ? (
                    <Link
                      href={`/deployments/${project.latestDeploymentId}`}
                      className="font-medium text-failed hover:underline"
                    >
                      Why it failed →
                    </Link>
                  ) : (
                    <Link
                      href={`/deployments/${project.latestDeploymentId}`}
                      className="font-medium text-fg hover:text-accent"
                    >
                      View logs →
                    </Link>
                  )}
                </div>
              </TiltCard3D>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
