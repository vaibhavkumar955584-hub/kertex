"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Github,
  Lock,
  Plus,
  Rocket,
  Search,
  Trash2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { PreDeployWarningsCard } from "@/components/PreDeployWarningsCard";
import { apiClient } from "@/lib/api-client";
import type { FrameworkType, GitHubRepo, PackageManager } from "@/lib/types";

interface MeResponse {
  authenticated?: boolean;
  login?: string;
  githubId?: number | null;
}

export default function NewProjectPage() {
  const router = useRouter();
  const [ownerInput, setOwnerInput] = useState("");
  const [repoFilter, setRepoFilter] = useState("");
  const [loadingRepos, setLoadingRepos] = useState(true);
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [reposError, setReposError] = useState<string | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [manualRepo, setManualRepo] = useState("");
  const [defaultBranch, setDefaultBranch] = useState("main");

  const [selectedRepoId, setSelectedRepoId] = useState<string>("");
  const [slug, setSlug] = useState("");
  const [framework, setFramework] = useState<FrameworkType>("VITE");
  const [packageManager, setPackageManager] = useState<PackageManager>("NPM");
  const [rootDir, setRootDir] = useState(".");
  const [buildCommand, setBuildCommand] = useState("npm run build");
  const [outputDir, setOutputDir] = useState("dist");
  const [nodeVersion, setNodeVersion] = useState("22.x");
  const [autoDeploy, setAutoDeploy] = useState(true);
  const [envVars, setEnvVars] = useState<{ key: string; value: string }[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isGitHubLinked = Boolean(me?.githubId != null && me?.login);

  const fetchRepos = async (owner?: string) => {
    setLoadingRepos(true);
    setReposError(null);
    try {
      const data = await apiClient.listRepos(owner);
      setRepos(data);
    } catch (err) {
      setReposError(err instanceof Error ? err.message : "Could not load GitHub repositories.");
      setRepos([]);
    } finally {
      setLoadingRepos(false);
    }
  };

  useEffect(() => {
    const repoParam = new URLSearchParams(window.location.search).get("repo")?.trim() ?? "";
    if (repoParam) {
      const cleaned = repoParam
        .replace(/^https?:\/\/github\.com\//i, "")
        .replace(/\.git$/i, "")
        .trim();
      if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(cleaned) && !cleaned.includes("..")) {
        setManualRepo(cleaned);
        const repoName = cleaned.split("/")[1] ?? "";
        if (repoName) {
          setSlug(repoName.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
        }
      }
    }

    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/me", { cache: "no-store" });
        const userData = res.ok ? ((await res.json()) as MeResponse) : null;
        if (active && userData) {
          setMe(userData);
        }
      } catch {
        // non-fatal; user can still paste owner/repo manually
      }
      if (active) {
        await fetchRepos();
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const filteredRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase();
    if (!q) return repos;
    return repos.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.detectedFramework.toLowerCase().includes(q),
    );
  }, [repos, repoFilter]);

  const selectedRepo = repos.find((r) => r.id === selectedRepoId) ?? null;
  const activeRepoFullName = manualRepo.trim() || selectedRepo?.fullName || "";

  const applyRepo = (repo: GitHubRepo) => {
    setSelectedRepoId(repo.id);
    setManualRepo(repo.fullName);
    setDefaultBranch(repo.defaultBranch || "main");
    const repoName = repo.fullName.split("/")[1] ?? repo.fullName;
    setSlug(repoName.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
    setFramework(repo.detectedFramework);
    setPackageManager(repo.detectedPackageManager);
    setRootDir(repo.suggestedRootDir);
    setBuildCommand(repo.suggestedBuildCommand);
    setOutputDir(repo.suggestedOutputDir);
    setNodeVersion(repo.suggestedNodeVersion);
  };

  const handleManualRepoChange = (val: string) => {
    setManualRepo(val);
    setSelectedRepoId("");
    const parts = val.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\.git$/, "").split("/");
    const repoName = parts[1] ?? "";
    if (repoName) {
      setSlug(repoName.toLowerCase().replace(/[^a-z0-9-]/g, "-"));
    }
  };

  const handleAddEnv = () => {
    setEnvVars((prev) => [...prev, { key: "", value: "" }]);
  };

  const handleRemoveEnv = (index: number) => {
    setEnvVars((prev) => prev.filter((_, i) => i !== index));
  };

  const handleEnvChange = (index: number, field: "key" | "value", value: string) => {
    setEnvVars((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedRepo = activeRepoFullName
      .replace(/^https?:\/\/github\.com\//, "")
      .replace(/\.git$/, "")
      .trim();

    if (!/^[^/\s]+\/[^/\s]+$/.test(cleanedRepo)) {
      setError("Enter a valid GitHub repository in owner/repo format (e.g. vitejs/vite).");
      return;
    }

    const cleanSlug = slug.trim().toLowerCase();
    if (!/^[a-z0-9](?:[a-z0-9-]{1,48}[a-z0-9])?$/.test(cleanSlug)) {
      setError("Project slug must be 3–50 lowercase letters, numbers, or hyphens.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const { deployment } = await apiClient.createProject({
        slug: cleanSlug,
        repoFullName: cleanedRepo,
        defaultBranch: defaultBranch.trim() || "main",
        framework,
        packageManager,
        rootDir: rootDir.trim() || ".",
        buildCommand: buildCommand.trim(),
        outputDir: outputDir.trim() || ".",
        nodeVersion,
        autoDeploy,
        envVars: envVars.filter((row) => row.key.trim().length > 0),
      });
      router.push(`/deployments/${deployment.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project.");
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="new" />

      <main className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <div className="flex flex-col gap-2">
          <Link
            href="/projects"
            className="inline-flex w-fit items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to projects</span>
          </Link>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            Deploy a GitHub repository
          </h1>
          <p className="text-sm text-fg-muted">
            Pick one of your GitHub repositories or paste any repository URL, then click Deploy.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-5">
          {/* Simple 1-step repo input + Deploy */}
          <section className="overflow-hidden rounded border border-border bg-surface p-5">
            <div className="flex flex-col gap-3">
              <label htmlFor="manualRepo" className="text-sm font-medium text-fg">
                GitHub repository
              </label>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  id="manualRepo"
                  type="text"
                  value={manualRepo}
                  onChange={(e) => handleManualRepoChange(e.target.value)}
                  placeholder="https://github.com/owner/repo or vitejs/vite"
                  autoFocus
                  className="h-11 flex-1 rounded border border-border bg-bg px-3.5 font-mono text-sm text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
                />
                <button
                  type="submit"
                  disabled={submitting || !activeRepoFullName}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded bg-accent px-6 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover disabled:opacity-60"
                >
                  <Rocket className="h-4 w-4" aria-hidden="true" />
                  <span>{submitting ? "Deploying..." : "Deploy"}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-fg-muted">
                <span className="font-mono">
                  {activeRepoFullName
                    ? `Preview path: /sites/${slug || "project"} · branch: ${defaultBranch || "main"}`
                    : "Supports Vite, Astro, CRA, Angular, Next.js static export, and plain HTML"}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="inline-flex items-center gap-1 font-medium text-fg hover:text-accent"
                >
                  <span>{showAdvanced ? "Hide" : "Show"} advanced settings</span>
                  {showAdvanced ? (
                    <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Auto-shown GitHub repository picker (OUTSIDE showAdvanced) */}
          {(loadingRepos || isGitHubLinked || repos.length > 0 || reposError) ? (
            <section className="overflow-hidden rounded border border-border bg-surface">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted px-4 py-3">
                <div className="flex items-center gap-2">
                  <Github className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                  <h2 className="text-[15px] font-semibold text-fg">
                    {isGitHubLinked
                      ? `Your GitHub repositories (@${me?.login})`
                      : "GitHub repositories"}
                  </h2>
                </div>
                {repos.length > 0 && (
                  <div className="relative w-full sm:w-56">
                    <Search
                      className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-muted"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={repoFilter}
                      onChange={(e) => setRepoFilter(e.target.value)}
                      placeholder="Filter repos..."
                      aria-label="Filter repositories"
                      className="h-8 w-full rounded border border-border bg-surface pl-8 pr-2.5 text-xs text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                )}
              </div>

              <div className="p-4">
                {loadingRepos ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {[1, 2, 3, 4].map((n) => (
                      <div
                        key={n}
                        className="h-16 animate-pulse rounded border border-border bg-surface-muted"
                      />
                    ))}
                  </div>
                ) : reposError ? (
                  <div
                    role="alert"
                    className="rounded border border-failed bg-failed-soft px-3.5 py-2.5 text-xs text-failed-soft-fg"
                  >
                    {reposError}
                  </div>
                ) : filteredRepos.length === 0 ? (
                  <p className="text-xs text-fg-muted">
                    {repos.length === 0
                      ? "No repositories returned for this account yet. Paste any owner/repo above to deploy."
                      : "No repositories match your filter."}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {filteredRepos.map((repo) => {
                      const active = repo.id === selectedRepoId;
                      return (
                        <button
                          key={repo.id}
                          type="button"
                          onClick={() => applyRepo(repo)}
                          className={`flex flex-col gap-1.5 rounded border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                            active
                              ? "border-accent bg-accent-soft"
                              : "border-border bg-surface hover:border-border-strong hover:bg-surface-muted"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-mono text-xs font-medium text-fg">
                              {repo.fullName}
                            </span>
                            {repo.isPrivate && (
                              <Lock className="h-3.5 w-3.5 shrink-0 text-fg-muted" aria-hidden="true" />
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                            <span>{repo.detectedFramework}</span>
                            <span>·</span>
                            <span>{repo.defaultBranch}</span>
                            {repo.updatedAt && (
                              <>
                                <span>·</span>
                                <span>{repo.updatedAt}</span>
                              </>
                            )}
                            {repo.previewWarnings.length > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-medium text-building">
                                  {repo.previewWarnings.length} warning
                                  {repo.previewWarnings.length === 1 ? "" : "s"}
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-surface-muted px-4 py-2.5 text-xs text-fg-muted">
              <span>Want to pick from a list instead of pasting a URL?</span>
              <a
                href="/api/auth/github"
                className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
              >
                <Github className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Connect GitHub to list your repos</span>
              </a>
            </div>
          )}

          {/* Show pre-deploy warnings immediately when a repo is selected */}
          {selectedRepo && selectedRepo.previewWarnings.length > 0 && (
            <PreDeployWarningsCard
              warnings={selectedRepo.previewWarnings}
              title={`Pre-deploy warning preview (${selectedRepo.fullName})`}
            />
          )}

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded border border-failed bg-failed-soft px-4 py-3 text-sm text-failed-soft-fg"
            >
              <span>{error}</span>
              {error.toLowerCase().includes("sign in") && (
                <a
                  href="/login"
                  className="inline-flex h-8 shrink-0 items-center rounded bg-accent px-3 text-xs font-medium text-accent-fg hover:bg-accent-hover"
                >
                  Sign in
                </a>
              )}
            </div>
          )}

          {showAdvanced && (
            <>
              {/* Branch & external owner lookup */}
              <section className="overflow-hidden rounded border border-border bg-surface">
                <div className="border-b border-border bg-surface-muted px-4 py-3">
                  <h2 className="text-[15px] font-semibold text-fg">Branch &amp; GitHub lookup</h2>
                </div>

                <div className="flex flex-col gap-4 p-4">
                  <div className="flex flex-col gap-1.5 sm:max-w-xs">
                    <label htmlFor="defaultBranch" className="text-xs font-medium text-fg">
                      Branch
                    </label>
                    <div className="relative flex items-center">
                      <GitBranch
                        className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-fg-muted"
                        aria-hidden="true"
                      />
                      <input
                        id="defaultBranch"
                        type="text"
                        value={defaultBranch}
                        onChange={(e) => setDefaultBranch(e.target.value)}
                        placeholder="main"
                        className="h-9 w-full rounded border border-border bg-bg pl-8 pr-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                      />
                    </div>
                  </div>

                  <div className="border-t border-border pt-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <div className="relative flex-1">
                        <Search
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
                          aria-hidden="true"
                        />
                        <input
                          type="text"
                          value={ownerInput}
                          onChange={(e) => setOwnerInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              fetchRepos(ownerInput);
                            }
                          }}
                          placeholder="Lookup public repos by another GitHub username or org..."
                          aria-label="GitHub username or organization"
                          className="h-9 w-full rounded border border-border bg-bg pl-9 pr-3 text-sm text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => fetchRepos(ownerInput)}
                        disabled={loadingRepos}
                        className="inline-flex h-9 shrink-0 items-center justify-center rounded border border-border bg-surface px-3.5 text-xs font-medium text-fg transition-colors hover:bg-surface-muted disabled:opacity-60"
                      >
                        {loadingRepos ? "Loading..." : "Fetch repos"}
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Build Overrides */}
              <section className="overflow-hidden rounded border border-border bg-surface">
                <div className="border-b border-border bg-surface-muted px-4 py-3">
                  <h2 className="text-[15px] font-semibold text-fg">Project &amp; build settings</h2>
                </div>
                <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label htmlFor="slug" className="text-xs font-medium text-fg">
                      Project slug
                    </label>
                    <input
                      id="slug"
                      type="text"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      placeholder="my-frontend-app"
                      className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="framework" className="text-xs font-medium text-fg">
                      Framework preset
                    </label>
                    <select
                      id="framework"
                      value={framework}
                      onChange={(e) => setFramework(e.target.value as FrameworkType)}
                      className="h-9 rounded border border-border bg-bg px-3 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                    >
                      <option value="VITE">Vite</option>
                      <option value="NEXT_EXPORT">Next.js (Static Export)</option>
                      <option value="CRA">Create React App</option>
                      <option value="ANGULAR">Angular</option>
                      <option value="ASTRO">Astro</option>
                      <option value="PLAIN_HTML">Plain HTML</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="nodeVersion" className="text-xs font-medium text-fg">
                      Node.js version
                    </label>
                    <select
                      id="nodeVersion"
                      value={nodeVersion}
                      onChange={(e) => setNodeVersion(e.target.value)}
                      className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                    >
                      <option value="22.x">22.x</option>
                      <option value="20.x">20.x</option>
                      <option value="18.x">18.x</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="rootDir" className="text-xs font-medium text-fg">
                      Root directory
                    </label>
                    <input
                      id="rootDir"
                      type="text"
                      value={rootDir}
                      onChange={(e) => setRootDir(e.target.value)}
                      placeholder="."
                      className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="outputDir" className="text-xs font-medium text-fg">
                      Output directory
                    </label>
                    <input
                      id="outputDir"
                      type="text"
                      value={outputDir}
                      onChange={(e) => setOutputDir(e.target.value)}
                      placeholder="dist"
                      className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 sm:col-span-2">
                    <label htmlFor="buildCommand" className="text-xs font-medium text-fg">
                      Build command
                    </label>
                    <input
                      id="buildCommand"
                      type="text"
                      value={buildCommand}
                      onChange={(e) => setBuildCommand(e.target.value)}
                      placeholder="npm run build"
                      className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>

                  <label className="flex items-center gap-2.5 text-sm text-fg sm:col-span-2">
                    <input
                      type="checkbox"
                      checked={autoDeploy}
                      onChange={(e) => setAutoDeploy(e.target.checked)}
                      className="h-4 w-4 rounded-sm border-border text-accent focus:ring-accent"
                    />
                    <span>Auto-deploy on push to default branch</span>
                  </label>
                </div>
              </section>

              {/* Environment Variables */}
              <section className="overflow-hidden rounded border border-border bg-surface">
                <div className="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
                  <div>
                    <h2 className="text-[15px] font-semibold text-fg">Environment variables</h2>
                    <p className="text-xs text-fg-muted">
                      Values are AES-256-GCM encrypted at rest and write-only after saving.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddEnv}
                    className="inline-flex h-8 items-center gap-1 rounded border border-border bg-surface px-2.5 text-xs font-medium text-fg hover:bg-surface-muted"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add variable</span>
                  </button>
                </div>

                <div className="flex flex-col gap-2.5 p-4">
                  {envVars.length === 0 ? (
                    <p className="text-xs text-fg-muted">
                      No environment variables added yet. Click &ldquo;Add variable&rdquo; if your build needs secrets.
                    </p>
                  ) : (
                    envVars.map((row, idx) => (
                      <div key={idx} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          placeholder="KEY"
                          value={row.key}
                          onChange={(e) => handleEnvChange(idx, "key", e.target.value)}
                          aria-label={`Environment variable key ${idx + 1}`}
                          className="h-9 flex-1 rounded border border-border bg-bg px-3 font-mono text-xs text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
                        />
                        <input
                          type="password"
                          placeholder="value"
                          value={row.value}
                          onChange={(e) => handleEnvChange(idx, "value", e.target.value)}
                          aria-label={`Environment variable value ${idx + 1}`}
                          className="h-9 flex-1 rounded border border-border bg-bg px-3 font-mono text-xs text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveEnv(idx)}
                          aria-label={`Remove variable ${idx + 1}`}
                          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-border bg-surface text-fg-muted hover:bg-failed-soft hover:text-failed"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </>
          )}
        </form>
      </main>
    </div>
  );
}
