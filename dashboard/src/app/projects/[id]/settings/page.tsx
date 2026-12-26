"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Save, Trash2 } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { apiClient } from "@/lib/api-client";
import type { FrameworkType, Project } from "@/lib/types";

interface EditableEnv {
  key: string;
  value: string;
  isSaved: boolean;
}

export default function ProjectSettingsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [project, setProject] = useState<Project | null>(null);
  const [loading, setLoading] = useState(true);

  const [framework, setFramework] = useState<FrameworkType>("VITE");
  const [rootDir, setRootDir] = useState(".");
  const [buildCommand, setBuildCommand] = useState("");
  const [outputDir, setOutputDir] = useState("dist");
  const [nodeVersion, setNodeVersion] = useState("22.x");
  const [autoDeploy, setAutoDeploy] = useState(true);
  const [savingBuild, setSavingBuild] = useState(false);
  const [buildSavedMsg, setBuildSavedMsg] = useState<string | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);

  const [envRows, setEnvRows] = useState<EditableEnv[]>([]);
  const [savingEnv, setSavingEnv] = useState(false);
  const [envSavedMsg, setEnvSavedMsg] = useState<string | null>(null);
  const [envError, setEnvError] = useState<string | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const id = params.id;
    Promise.all([apiClient.getProject(id), apiClient.listEnvVars(id)])
      .then(([proj, env]) => {
        if (!mounted || !proj) return;
        setProject(proj);
        setFramework(proj.framework);
        setRootDir(proj.rootDir);
        setBuildCommand(proj.buildCommand);
        setOutputDir(proj.outputDir);
        setNodeVersion(proj.nodeVersion);
        setAutoDeploy(proj.autoDeploy);
        setEnvRows(env.map((e) => ({ key: e.key, value: "", isSaved: true })));
      })
      .catch((err) => {
        if (mounted) {
          setLoadError(err instanceof Error ? err.message : "Failed to load project settings.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [params.id]);

  const handleSaveBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setSavingBuild(true);
    setBuildSavedMsg(null);
    setBuildError(null);
    try {
      const updated = await apiClient.updateProject(project.id, {
        framework,
        rootDir: rootDir.trim() || ".",
        buildCommand: buildCommand.trim(),
        outputDir: outputDir.trim() || ".",
        nodeVersion,
        autoDeploy,
      });
      setProject(updated);
      setBuildSavedMsg("Build settings saved.");
    } catch (err) {
      setBuildError(err instanceof Error ? err.message : "Failed to save build settings.");
    } finally {
      setSavingBuild(false);
    }
  };

  const handleSaveEnv = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!project) return;
    setSavingEnv(true);
    setEnvSavedMsg(null);
    setEnvError(null);
    try {
      const saved = await apiClient.saveEnvVars(
        project.id,
        envRows
          .filter((r) => r.key.trim().length > 0)
          .map((r) => ({ key: r.key.trim(), value: r.value || undefined })),
      );
      setEnvRows(saved.map((e) => ({ key: e.key, value: "", isSaved: true })));
      setEnvSavedMsg("Environment variables encrypted and saved. Values are write-only.");
    } catch (err) {
      setEnvError(err instanceof Error ? err.message : "Failed to save environment variables.");
    } finally {
      setSavingEnv(false);
    }
  };

  const handleDelete = async () => {
    if (!project || deleteConfirm !== project.slug) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiClient.deleteProject(project.id);
      router.push("/projects");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete project.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="projects" />

      {project && (
        <div className="border-b border-border bg-surface">
          <div className="mx-auto flex max-w-[1000px] items-center gap-6 overflow-x-auto px-4 md:px-6">
            <Link
              href={`/projects/${project.id}`}
              className="whitespace-nowrap border-b-2 border-transparent py-3 text-sm font-medium text-fg-muted hover:text-fg"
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
              className="whitespace-nowrap border-b-2 border-accent py-3 text-sm font-medium text-fg"
            >
              Settings
            </Link>
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1000px] flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        {loading ? (
          <div className="h-48 animate-pulse rounded border border-border bg-surface" />
        ) : loadError ? (
          <div role="alert" className="rounded border border-failed bg-failed-soft p-8 text-center">
            <h1 className="text-lg font-semibold text-failed-soft-fg">Could not load settings</h1>
            <p className="mt-1 text-sm text-failed-soft-fg">{loadError}</p>
          </div>
        ) : !project ? (
          <div className="rounded border border-border bg-surface p-8 text-center">
            <h1 className="text-lg font-semibold text-fg">Project not found</h1>
          </div>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-fg">
                {project.slug} settings
              </h1>
              <p className="mt-1 font-mono text-xs text-fg-muted">{project.repoFullName}</p>
            </div>

            {/* Build Settings */}
            <form
              onSubmit={handleSaveBuild}
              className="overflow-hidden rounded border border-border bg-surface"
            >
              <div className="border-b border-border bg-surface-muted px-4 py-3">
                <h2 className="text-[15px] font-semibold text-fg">Build &amp; deployment</h2>
              </div>
              <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="s-framework" className="text-xs font-medium text-fg">
                    Framework preset
                  </label>
                  <select
                    id="s-framework"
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
                  <label htmlFor="s-node" className="text-xs font-medium text-fg">
                    Node.js version
                  </label>
                  <select
                    id="s-node"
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
                  <label htmlFor="s-root" className="text-xs font-medium text-fg">
                    Root directory
                  </label>
                  <input
                    id="s-root"
                    type="text"
                    value={rootDir}
                    onChange={(e) => setRootDir(e.target.value)}
                    className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="s-output" className="text-xs font-medium text-fg">
                    Output directory
                  </label>
                  <input
                    id="s-output"
                    type="text"
                    value={outputDir}
                    onChange={(e) => setOutputDir(e.target.value)}
                    className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="flex flex-col gap-1.5 sm:col-span-2">
                  <label htmlFor="s-build" className="text-xs font-medium text-fg">
                    Build command
                  </label>
                  <input
                    id="s-build"
                    type="text"
                    value={buildCommand}
                    onChange={(e) => setBuildCommand(e.target.value)}
                    className="h-9 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                  />
                </div>

                <div className="flex items-center justify-between rounded border border-border bg-bg px-3.5 py-3 sm:col-span-2">
                  <div>
                    <p className="text-sm font-medium text-fg">Auto-deploy on push</p>
                    <p className="text-xs text-fg-muted">
                      Automatically build and publish commits pushed to{" "}
                      <span className="font-mono">{project.defaultBranch}</span>.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoDeploy}
                    aria-label="Toggle auto-deploy on push"
                    onClick={() => setAutoDeploy((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors ${
                      autoDeploy ? "border-accent bg-accent" : "border-border bg-surface-muted"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                        autoDeploy ? "translate-x-5" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-border px-4 py-3">
                <span className={`text-xs ${buildError ? "text-failed" : "text-ready"}`}>
                  {buildError ?? buildSavedMsg ?? ""}
                </span>
                <button
                  type="submit"
                  disabled={savingBuild}
                  className="inline-flex h-9 items-center gap-1.5 rounded bg-accent px-4 text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>{savingBuild ? "Saving..." : "Save changes"}</span>
                </button>
              </div>
            </form>

            {/* Write-Only Environment Variables */}
            <form
              onSubmit={handleSaveEnv}
              className="overflow-hidden rounded border border-border bg-surface"
            >
              <div className="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
                <div>
                  <h2 className="text-[15px] font-semibold text-fg">Environment variables</h2>
                  <p className="text-xs text-fg-muted">
                    Write-only after saving. Leave value blank to keep the existing encrypted value.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEnvRows((prev) => [...prev, { key: "", value: "", isSaved: false }])
                  }
                  className="inline-flex h-8 items-center gap-1 rounded border border-border bg-surface px-2.5 text-xs font-medium text-fg hover:bg-surface-muted"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add variable</span>
                </button>
              </div>

              <div className="flex flex-col gap-2.5 p-4">
                {envRows.length === 0 ? (
                  <p className="text-sm text-fg-muted">No environment variables configured.</p>
                ) : (
                  envRows.map((row, idx) => (
                    <div key={idx} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        placeholder="KEY"
                        value={row.key}
                        onChange={(e) =>
                          setEnvRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)),
                          )
                        }
                        className="h-9 flex-1 rounded border border-border bg-bg px-3 font-mono text-xs text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                      />
                      <input
                        type="password"
                        placeholder={row.isSaved ? "•••••••• (encrypted)" : "New secret value"}
                        value={row.value}
                        onChange={(e) =>
                          setEnvRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)),
                          )
                        }
                        className="h-9 flex-1 rounded border border-border bg-bg px-3 font-mono text-xs text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEnvRows((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label={`Remove ${row.key || "variable"}`}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded border border-border bg-surface text-fg-muted hover:bg-failed-soft hover:text-failed"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="flex items-center justify-between border-t border-border px-4 py-3">
                <span className={`text-xs ${envError ? "text-failed" : "text-ready"}`}>
                  {envError ?? envSavedMsg ?? ""}
                </span>
                <button
                  type="submit"
                  disabled={savingEnv}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-4 text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-60"
                >
                  {savingEnv ? "Saving..." : "Save variables"}
                </button>
              </div>
            </form>

            {/* Danger Zone */}
            <section className="overflow-hidden rounded border border-failed bg-surface">
              <div className="border-b border-border bg-failed-soft px-4 py-3">
                <h2 className="text-[15px] font-semibold text-failed-soft-fg">Danger zone</h2>
              </div>
              <div className="flex flex-col gap-3 p-4">
                <p className="text-sm text-fg-muted">
                  Deleting <span className="font-mono font-medium text-fg">{project.slug}</span>{" "}
                  removes all deployments, logs, and environment variables permanently. Type{" "}
                  <span className="font-mono font-medium text-fg">{project.slug}</span> to confirm.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={deleteConfirm}
                    onChange={(e) => setDeleteConfirm(e.target.value)}
                    placeholder={project.slug}
                    aria-label={`Type ${project.slug} to confirm deletion`}
                    className="h-9 flex-1 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-failed"
                  />
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={deleteConfirm !== project.slug || deleting}
                    className="inline-flex h-9 shrink-0 items-center justify-center rounded bg-failed px-4 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                  >
                    {deleting ? "Deleting..." : "Delete project"}
                  </button>
                </div>
                {deleteError && (
                  <p role="alert" className="text-xs text-failed">
                    {deleteError}
                  </p>
                )}
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
