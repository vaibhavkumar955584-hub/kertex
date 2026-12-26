"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Github,
  Info,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { PreDeployWarningsCard } from "@/components/PreDeployWarningsCard";
import { StatusBadge } from "@/components/StatusBadge";
import { TiltCard3D } from "@/components/TiltCard3D";
import type {
  DeploymentStatus,
  ErrorDiagnosis,
  FrameworkType,
  PackageManager,
  PreDeployWarning,
} from "@/lib/types";

interface PublicSiteData {
  name?: string;
  slug: string;
  repoFullName: string;
  defaultBranch: string;
  framework: FrameworkType;
  packageManager: PackageManager;
  rootDir: string;
  buildCommand: string;
  outputDir: string;
  nodeVersion: string;
  latestStatus: DeploymentStatus;
  latestCommitSha: string;
  latestCommitMessage: string;
  latestDeploymentId: string;
  updatedAt: string;
  diagnosis?: ErrorDiagnosis | null;
  warnings: PreDeployWarning[];
  logCount?: number;
}

const FRAMEWORK_LABELS: Record<FrameworkType, string> = {
  VITE: "Vite",
  CRA: "Create React App",
  ANGULAR: "Angular",
  ASTRO: "Astro",
  NEXT_EXPORT: "Next.js (Static Export)",
  PLAIN_HTML: "Plain HTML",
};

export default function PublicSitePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [site, setSite] = useState<PublicSiteData | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let mounted = true;
    fetch(`/api/sites/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 404) {
          if (mounted) setNotFound(true);
          return;
        }
        if (!res.ok) {
          throw new Error(`Failed to load deployment (${res.status})`);
        }
        const data = (await res.json()) as PublicSiteData;
        if (mounted) setSite(data);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Could not load site details.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [slug]);

  const handleCopyShareLink = async () => {
    const shareUrl =
      typeof window !== "undefined" ? window.location.href : `/sites/${slug}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = shareUrl;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const spotlightTint =
    site?.latestStatus === "FAILED"
      ? "failed"
      : site?.latestStatus === "READY"
        ? "ready"
        : "accent";

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />

      <main className="relative flex-1">
        <div
          aria-hidden="true"
          className="bg-grid-subtle pointer-events-none absolute inset-x-0 top-0 h-[360px]"
        />

        <div className="relative mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 py-10 md:px-6 md:py-12">
          {loading ? (
            <div className="flex flex-col gap-4">
              <div className="h-44 animate-pulse rounded border border-border bg-surface" />
              <div className="h-32 animate-pulse rounded border border-border bg-surface" />
            </div>
          ) : notFound ? (
            <section className="mx-auto flex w-full max-w-lg flex-col items-center gap-4 rounded border border-border bg-surface p-10 text-center">
              <span className="font-mono text-xs uppercase tracking-wider text-fg-muted">
                404 · Not found
              </span>
              <h1 className="text-xl font-semibold text-fg">
                No deployment found for &ldquo;{slug}&rdquo;
              </h1>
              <p className="text-sm text-fg-muted">
                This site slug does not exist yet or may have been deleted by its owner.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Link
                  href="/projects"
                  className="inline-flex h-9 items-center rounded border border-border bg-surface px-4 text-sm font-medium text-fg hover:bg-surface-muted"
                >
                  View projects
                </Link>
                <Link
                  href="/new"
                  className="inline-flex h-9 items-center rounded bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover"
                >
                  Deploy a repo
                </Link>
              </div>
            </section>
          ) : error ? (
            <section
              role="alert"
              className="rounded border border-failed bg-failed-soft p-6 text-center"
            >
              <h1 className="text-base font-semibold text-failed-soft-fg">
                Could not load deployment page
              </h1>
              <p className="mt-1 text-sm text-failed-soft-fg">{error}</p>
            </section>
          ) : site ? (
            <>
              {/* Hero Public Deployment Card */}
              <TiltCard3D
                maxTilt={3}
                spotlightTint={spotlightTint}
                className="overflow-hidden rounded border border-border bg-surface"
              >
                <div className="flex flex-col justify-between gap-4 border-b border-border bg-surface-muted px-5 py-4 sm:flex-row sm:items-center">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="truncate text-xl font-semibold tracking-tight text-fg">
                        {site.slug}
                      </h1>
                      <StatusBadge status={site.latestStatus} />
                    </div>
                    <p className="mt-1 truncate font-mono text-xs text-fg-muted">
                      {site.repoFullName} · {site.defaultBranch}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyShareLink}
                      className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-3 text-xs font-medium text-fg transition-colors hover:border-border-strong hover:bg-surface-muted"
                    >
                      {copied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-ready" aria-hidden="true" />
                          <span>Copied link</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5 text-fg-muted" aria-hidden="true" />
                          <span>Copy share link</span>
                        </>
                      )}
                    </button>

                    <a
                      href={`https://github.com/${site.repoFullName}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded bg-accent px-3.5 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover"
                    >
                      <Github className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Open on GitHub</span>
                      <ExternalLink className="h-3 w-3 opacity-80" aria-hidden="true" />
                    </a>
                  </div>
                </div>

                {/* Detected Stack Metadata */}
                <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-fg-muted">
                      Framework
                    </p>
                    <p className="mt-1 text-sm font-medium text-fg">
                      {FRAMEWORK_LABELS[site.framework] ?? site.framework}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-fg-muted">
                      Package mgr
                    </p>
                    <p className="mt-1 font-mono text-sm text-fg">
                      {site.packageManager?.toLowerCase() || "npm"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-fg-muted">
                      Node version
                    </p>
                    <p className="mt-1 font-mono text-sm text-fg">{site.nodeVersion || "22.x"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wide text-fg-muted">
                      Output dir
                    </p>
                    <p className="mt-1 font-mono text-sm text-fg">{site.outputDir || "dist"}</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 border-t border-border bg-bg px-5 py-3.5 text-xs sm:grid-cols-2">
                  <div className="flex min-w-0 items-center gap-2 font-mono text-fg-muted">
                    <span className="shrink-0">build:</span>
                    <span className="truncate text-fg">
                      {site.buildCommand || "(none)"}
                    </span>
                  </div>
                  <div className="flex min-w-0 items-center gap-2 font-mono text-fg-muted sm:justify-end">
                    <GitBranch className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="shrink-0">{site.defaultBranch}</span>
                    {site.latestCommitSha && (
                      <>
                        <GitCommitHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="shrink-0 text-fg">
                          {site.latestCommitSha.slice(0, 7)}
                        </span>
                      </>
                    )}
                    {site.latestCommitMessage && (
                      <span className="truncate font-sans text-fg-muted">
                        — {site.latestCommitMessage}
                      </span>
                    )}
                  </div>
                </div>
              </TiltCard3D>

              {/* Plain-Language Error Explainer Summary if FAILED */}
              {site.latestStatus === "FAILED" && site.diagnosis && (
                <section className="overflow-hidden rounded border border-failed bg-surface">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-failed-soft px-4 py-3">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 text-failed" aria-hidden="true" />
                      <h2 className="text-[15px] font-semibold text-failed-soft-fg">
                        Why the latest build failed
                      </h2>
                    </div>
                    <span className="rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-xs text-fg-muted">
                      {site.diagnosis.code}
                    </span>
                  </div>
                  <div className="flex flex-col gap-3 p-5">
                    <h3 className="text-base font-semibold text-fg">
                      {site.diagnosis.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-fg-muted">
                      {site.diagnosis.explanation}
                    </p>
                    <p className="text-sm text-fg">
                      <span className="font-medium">Suggested fix:</span>{" "}
                      <span className="text-fg-muted">{site.diagnosis.suggestedFix}</span>
                    </p>
                    {site.latestDeploymentId && (
                      <div className="pt-1">
                        <Link
                          href={`/deployments/${site.latestDeploymentId}`}
                          className="inline-flex h-9 items-center gap-1.5 rounded bg-accent px-3.5 text-xs font-medium text-accent-fg hover:bg-accent-hover"
                        >
                          <span>Inspect logs &amp; AI-agent report</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    )}
                  </div>
                </section>
              )}

              {/* Pre-deploy warnings summary */}
              {site.warnings.length > 0 ? (
                <PreDeployWarningsCard warnings={site.warnings} />
              ) : (
                <section className="flex items-center justify-between gap-3 rounded border border-border bg-surface px-5 py-4">
                  <div className="flex items-center gap-2.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-ready" aria-hidden="true" />
                    <span className="text-sm font-medium text-fg">
                      No pre-deploy warnings detected
                    </span>
                  </div>
                  <span className="rounded-sm border border-border bg-ready-soft px-2 py-0.5 text-xs font-medium text-ready-soft-fg">
                    Clean scan
                  </span>
                </section>
              )}

              {/* Footer action + honest VPS note */}
              <div className="flex flex-col justify-between gap-3 rounded border border-border bg-surface-muted px-4 py-3 text-xs text-fg-muted sm:flex-row sm:items-center">
                <div className="flex items-start gap-2 sm:items-center">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 sm:mt-0" aria-hidden="true" />
                  <span>
                    Live static bundle hosting runs on a self-hosted VPS Docker worker (
                    <span className="font-mono text-fg">infra/docker-compose.yml</span>).
                  </span>
                </div>
                {site.latestDeploymentId && (
                  <Link
                    href={`/deployments/${site.latestDeploymentId}`}
                    className="shrink-0 font-medium text-accent hover:underline"
                  >
                    View full deployment →
                  </Link>
                )}
              </div>
            </>
          ) : null}
        </div>
      </main>
    </div>
  );
}
