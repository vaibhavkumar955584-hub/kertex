"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { AlertCircle, ArrowUpRight, ExternalLink, Github, X } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import type { DeploymentStatus, ErrorDiagnosis } from "@/lib/types";

type PreviewMode = "EXTERNAL_LIVE" | "STATIC_RAW" | "NONE";

interface PublicSiteResponse {
  name?: string;
  slug: string;
  repoFullName: string;
  defaultBranch?: string;
  latestStatus: DeploymentStatus;
  latestDeploymentId: string;
  diagnosis?: ErrorDiagnosis | null;
  previewMode?: PreviewMode;
  externalUrl?: string | null;
  staticEntryUrl?: string | null;
}

export default function PublicSitePage() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;

  const [site, setSite] = useState<PublicSiteResponse | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pillVisible, setPillVisible] = useState(true);

  useEffect(() => {
    let mounted = true;
    fetch(`/api/sites/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 404) {
          if (mounted) setNotFound(true);
          return;
        }
        if (!res.ok) {
          throw new Error(`Failed to load site (${res.status})`);
        }
        const data = (await res.json()) as PublicSiteResponse;
        if (mounted) setSite(data);
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : "Could not load site.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [slug]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-sm text-fg-muted">
        Loading {slug}...
      </div>
    );
  }

  if (notFound) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg p-6">
        <div className="flex w-full max-w-md flex-col items-center gap-4 rounded border border-border bg-surface p-8 text-center">
          <span className="font-mono text-xs uppercase tracking-wider text-fg-muted">
            404 · Not found
          </span>
          <h1 className="text-lg font-semibold text-fg">
            No site found for &ldquo;{slug}&rdquo;
          </h1>
          <p className="text-sm text-fg-muted">
            This slug does not exist or may have been deleted.
          </p>
          <div className="flex items-center gap-2.5 pt-1">
            <Link
              href="/projects"
              className="inline-flex h-9 items-center rounded border border-border bg-surface px-4 text-sm font-medium text-fg hover:bg-surface-muted"
            >
              Projects
            </Link>
            <Link
              href="/new"
              className="inline-flex h-9 items-center rounded bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover"
            >
              Deploy a repo
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (error || !site) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg p-6">
        <div
          role="alert"
          className="flex w-full max-w-md flex-col items-center gap-3 rounded border border-failed bg-failed-soft p-8 text-center"
        >
          <AlertCircle className="h-6 w-6 text-failed" aria-hidden="true" />
          <h1 className="text-base font-semibold text-failed-soft-fg">
            Could not load site
          </h1>
          <p className="text-sm text-failed-soft-fg">{error ?? "Unknown error."}</p>
        </div>
      </main>
    );
  }

  const siteTitle = site.name || site.slug;
  const previewMode: PreviewMode = site.previewMode ?? "NONE";

  if (previewMode === "EXTERNAL_LIVE" && site.externalUrl) {
    return (
      <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-white">
        <iframe
          src={site.externalUrl}
          title={siteTitle}
          className="h-full w-full border-0 bg-white"
        />

        {pillVisible && (
          <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-white/15 bg-black/80 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-md">
            <Link
              href={site.latestDeploymentId ? `/deployments/${site.latestDeploymentId}` : "/projects"}
              className="font-medium text-white/90 transition-colors hover:text-white"
            >
              Kertex
            </Link>
            <span className="h-3 w-px bg-white/20" aria-hidden="true" />
            <a
              href={site.externalUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-white/85 transition-colors hover:text-white"
            >
              <span>Open</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => setPillVisible(false)}
              aria-label="Dismiss Kertex overlay"
              className="ml-0.5 rounded-full p-0.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    );
  }

  if (previewMode === "STATIC_RAW" && site.staticEntryUrl) {
    return (
      <div className="fixed inset-0 h-screen w-screen overflow-hidden bg-white">
        <iframe
          src={site.staticEntryUrl}
          title={siteTitle}
          sandbox="allow-scripts allow-forms allow-popups"
          className="h-full w-full border-0 bg-white"
        />

        {pillVisible && (
          <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-white/15 bg-black/80 px-3 py-1.5 text-xs text-white shadow-lg backdrop-blur-md">
            <Link
              href={site.latestDeploymentId ? `/deployments/${site.latestDeploymentId}` : "/projects"}
              className="font-medium text-white/90 transition-colors hover:text-white"
            >
              Kertex · Details
            </Link>
            <span className="h-3 w-px bg-white/20" aria-hidden="true" />
            <a
              href={site.staticEntryUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-white/85 transition-colors hover:text-white"
            >
              <span>Open raw</span>
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={() => setPillVisible(false)}
              aria-label="Dismiss Kertex overlay"
              className="ml-0.5 rounded-full p-0.5 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    );
  }

  const isFailed = site.latestStatus === "FAILED";
  const reason = isFailed
    ? site.diagnosis?.title || "The latest build failed before producing deployable output."
    : "No live URL or pre-built index.html was found in this repository.";

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg p-6">
      <div className="flex w-full max-w-md flex-col gap-5 rounded border border-border bg-surface p-7">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold text-fg">{siteTitle}</h1>
            <p className="mt-0.5 truncate font-mono text-xs text-fg-muted">
              {site.repoFullName}
            </p>
          </div>
          <StatusBadge status={site.latestStatus} />
        </div>

        <p className="text-sm leading-relaxed text-fg-muted">{reason}</p>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <a
            href={`https://github.com/${site.repoFullName}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded border border-border bg-surface px-3.5 text-xs font-medium text-fg transition-colors hover:bg-surface-muted"
          >
            <Github className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open on GitHub</span>
            <ExternalLink className="h-3 w-3 text-fg-muted" aria-hidden="true" />
          </a>

          {site.latestDeploymentId && (
            <Link
              href={`/deployments/${site.latestDeploymentId}`}
              className="inline-flex h-9 flex-1 items-center justify-center rounded bg-accent px-3.5 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover"
            >
              View build logs &amp; AI Fix Prompt
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
