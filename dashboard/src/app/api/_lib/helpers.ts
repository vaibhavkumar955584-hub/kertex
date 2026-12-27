import { NextResponse } from "next/server";
import { ensureSchema, getDb, isUuid, type WorkspaceUser } from "@/lib/db";
import { getSessionUser } from "@/lib/session";

export class AuthRequiredError extends Error {
  constructor(message = "Sign in with Google or GitHub to access your workspace.") {
    super(message);
    this.name = "AuthRequiredError";
  }
}
import type {
  Deployment,
  DeploymentStage,
  DeploymentStatus,
  ErrorDiagnosis,
  FrameworkType,
  PackageManager,
  PreDeployWarning,
  Project,
} from "@/lib/types";

export function apiError(code: string, message: string, status: number): NextResponse {
  return NextResponse.json({ code, message }, { status });
}

export function handleRouteError(err: unknown, fallbackMessage = "Internal server error"): NextResponse {
  if (err instanceof AuthRequiredError) {
    return apiError("UNAUTHENTICATED", err.message, 401);
  }
  const message = err instanceof Error ? err.message : fallbackMessage;
  if (message.includes("DATABASE_URL")) {
    return apiError("DB_NOT_CONFIGURED", "DATABASE_URL is not configured on the server.", 503);
  }
  console.error("[kertex:api]", err);
  return apiError("INTERNAL_ERROR", message || fallbackMessage, 500);
}

export function isSafeRelativeDir(value: string): boolean {
  if (!value || value.includes("\0") || value.includes("\\")) return false;
  if (value.startsWith("/")) return false;
  const segments = value.split("/");
  return segments.every((seg) => seg !== "..");
}

export function normalizeRepoFullName(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const isSafeSegment = (s: string) =>
    Boolean(s) &&
    s !== "." &&
    s !== ".." &&
    !s.includes("..") &&
    /^[A-Za-z0-9_.-]+$/.test(s);

  // Match full GitHub URL: https://github.com/owner/repo(.git)?
  const urlMatch = trimmed.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, "");
    if (isSafeSegment(owner) && isSafeSegment(repo)) return `${owner}/${repo}`;
    return null;
  }

  // Match owner/repo
  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    const owner = slugMatch[1];
    const repo = slugMatch[2].replace(/\.git$/i, "");
    if (isSafeSegment(owner) && isSafeSegment(repo)) return `${owner}/${repo}`;
    return null;
  }

  return null;
}

export function formatRelativeTime(value: unknown): string {
  if (!value) return "just now";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);

  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

export function formatTimestampUtc(value: unknown): string {
  if (!value) return new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

function formatClock(value: unknown): string | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString().slice(11, 19);
}

export function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function buildStages(
  status: DeploymentStatus,
  createdAt?: unknown,
  startedAt?: unknown,
  finishedAt?: unknown,
  durationMs?: number | null,
): DeploymentStage[] {
  const totalLabel =
    durationMs != null ? `${(durationMs / 1000).toFixed(1)}s total` : undefined;
  const tQueued = formatClock(createdAt);
  const tStarted = formatClock(startedAt);
  const tFinished = formatClock(finishedAt);

  if (status === "QUEUED") {
    return [
      { name: "Queued", state: "active", startedAt: tQueued, duration: "waiting" },
      { name: "Building", state: "pending" },
      { name: "Publishing", state: "pending" },
      { name: "Ready", state: "pending" },
    ];
  }

  if (status === "BUILDING") {
    return [
      { name: "Queued", state: "completed", startedAt: tQueued },
      { name: "Building", state: "active", startedAt: tStarted, duration: "running..." },
      { name: "Publishing", state: "pending" },
      { name: "Ready", state: "pending" },
    ];
  }

  if (status === "PUBLISHING") {
    return [
      { name: "Queued", state: "completed", startedAt: tQueued },
      { name: "Building", state: "completed", startedAt: tStarted },
      { name: "Publishing", state: "active", duration: "publishing..." },
      { name: "Ready", state: "pending" },
    ];
  }

  if (status === "READY") {
    return [
      { name: "Queued", state: "completed", startedAt: tQueued },
      { name: "Building", state: "completed", startedAt: tStarted },
      { name: "Publishing", state: "completed" },
      { name: "Ready", state: "completed", startedAt: tFinished, duration: totalLabel },
    ];
  }

  if (status === "CANCELLED") {
    return [
      { name: "Queued", state: "completed", startedAt: tQueued },
      { name: "Building", state: "failed", startedAt: tStarted },
      { name: "Cancelled", state: "failed", startedAt: tFinished, duration: totalLabel },
    ];
  }

  if (status === "TIMED_OUT") {
    return [
      { name: "Queued", state: "completed", startedAt: tQueued },
      { name: "Building", state: "failed", startedAt: tStarted },
      { name: "Timed out", state: "failed", startedAt: tFinished, duration: totalLabel },
    ];
  }

  // FAILED
  return [
    { name: "Queued", state: "completed", startedAt: tQueued },
    { name: "Building", state: "failed", startedAt: tStarted },
    { name: "Publishing", state: "pending" },
    { name: "Failed", state: "failed", startedAt: tFinished, duration: totalLabel },
  ];
}

export function mapTriggerSource(raw: unknown): Deployment["triggeredBy"] {
  const s = String(raw ?? "MANUAL").toUpperCase();
  if (s === "GITHUB_PUSH" || s === "GITHUB-PUSH" || s === "WEBHOOK") return "github-push";
  if (s === "ROLLBACK") return "rollback";
  if (s === "CLI") return "cli";
  return "manual";
}

export function getLiveUrlForProject(slug: string): string {
  const sitesDomain = process.env.SITES_DOMAIN?.trim().replace(/^\.+|\.+$/g, "");
  if (sitesDomain) {
    return `https://${slug}.${sitesDomain}`;
  }
  return `/sites/${slug}`;
}

export function mapProjectRow(
  row: Record<string, unknown>,
  envKeys: string[] = [],
): Project {
  const slug = String(row.slug);
  const currentDeploymentId = row.current_deployment_id ? String(row.current_deployment_id) : null;
  const pinned = Boolean(row.pinned);
  const latestStatus = (row.latest_status
    ? String(row.latest_status).toUpperCase()
    : currentDeploymentId
      ? "READY"
      : "QUEUED") as DeploymentStatus;
  const latestDeploymentId = row.latest_deployment_id
    ? String(row.latest_deployment_id)
    : currentDeploymentId ?? "";

  return {
    id: String(row.id),
    slug,
    repoFullName: String(row.repo_full_name),
    defaultBranch: String(row.default_branch ?? "main"),
    framework: String(row.framework ?? "VITE") as FrameworkType,
    packageManager: String(row.package_manager ?? "NPM") as PackageManager,
    rootDir: String(row.root_dir ?? "."),
    buildCommand: row.build_cmd != null ? String(row.build_cmd) : "",
    outputDir: String(row.output_dir ?? "dist"),
    nodeVersion: String(row.node_version ?? "22.x"),
    autoDeploy: Boolean(row.auto_deploy),
    liveUrl: currentDeploymentId ? getLiveUrlForProject(slug) : null,
    latestStatus,
    latestDeploymentId,
    latestCommitSha: row.latest_commit_sha ? String(row.latest_commit_sha).slice(0, 7) : "HEAD",
    latestCommitMessage: row.latest_commit_message ? String(row.latest_commit_message) : "",
    updatedAt: formatRelativeTime(row.updated_at ?? row.created_at),
    pinnedDeploymentId: pinned ? currentDeploymentId : null,
    envKeys,
  };
}

export function mapDeploymentRow(
  row: Record<string, unknown>,
  logs: string[] = [],
  envKeys: string[] = [],
): Deployment {
  const status = String(row.status ?? "QUEUED").toUpperCase() as DeploymentStatus;
  const durationMs = row.duration_ms != null ? Number(row.duration_ms) : null;
  const warnings = safeJsonParse<PreDeployWarning[]>(row.warnings_json, []);
  const diagnosis = safeJsonParse<ErrorDiagnosis | null>(row.diagnosis_json, null);
  const id = String(row.id);
  const currentDeploymentId = row.current_deployment_id ? String(row.current_deployment_id) : null;
  const isLive = currentDeploymentId === id;
  const isPinned = isLive && Boolean(row.current_pinned);

  return {
    id,
    projectId: String(row.project_id),
    projectSlug: String(row.project_slug ?? ""),
    branch: String(row.branch ?? "main"),
    commitSha: row.commit_sha ? String(row.commit_sha).slice(0, 7) : "HEAD",
    commitMessage: row.commit_message ? String(row.commit_message) : "",
    triggeredBy: mapTriggerSource(row.trigger_source),
    status,
    createdAt: formatTimestampUtc(row.created_at),
    durationSeconds: durationMs != null ? Math.max(1, Math.round(durationMs / 1000)) : undefined,
    liveUrl: (() => {
      if (status !== "READY") {
        return null;
      }
      const slug = row.project_slug ? String(row.project_slug) : "";
      if (slug && (isLive || Boolean(row.preview_url))) {
        return getLiveUrlForProject(slug);
      }
      return null;
    })(),
    isLive,
    isPinned,
    framework: String(row.framework ?? "VITE") as FrameworkType,
    packageManager: String(row.package_manager ?? "NPM") as PackageManager,
    rootDir: String(row.root_dir ?? "."),
    buildCommand: row.build_cmd != null ? String(row.build_cmd) : "",
    outputDir: String(row.output_dir ?? "dist"),
    nodeVersion: String(row.node_version ?? "22.x"),
    stages: buildStages(status, row.created_at, row.started_at, row.finished_at, durationMs),
    logs,
    warnings,
    diagnosis,
    envKeys,
  };
}

export async function findProjectRowForUser(
  idOrSlug: string,
  userId: string,
): Promise<Record<string, unknown> | null> {
  await ensureSchema();
  const sql = getDb();

  const rows = isUuid(idOrSlug)
    ? ((await sql`
        SELECT p.*,
               pc.deployment_id AS current_deployment_id,
               pc.pinned AS pinned,
               ld.id AS latest_deployment_id,
               ld.status AS latest_status,
               ld.commit_sha AS latest_commit_sha,
               ld.commit_message AS latest_commit_message
        FROM projects p
        LEFT JOIN project_current pc ON pc.project_id = p.id
        LEFT JOIN LATERAL (
          SELECT id, status, commit_sha, commit_message
          FROM deployments d
          WHERE d.project_id = p.id
          ORDER BY d.seq DESC
          LIMIT 1
        ) ld ON TRUE
        WHERE p.id = ${idOrSlug}::uuid AND p.user_id = ${userId}::uuid
        LIMIT 1
      `) as Record<string, unknown>[])
    : ((await sql`
        SELECT p.*,
               pc.deployment_id AS current_deployment_id,
               pc.pinned AS pinned,
               ld.id AS latest_deployment_id,
               ld.status AS latest_status,
               ld.commit_sha AS latest_commit_sha,
               ld.commit_message AS latest_commit_message
        FROM projects p
        LEFT JOIN project_current pc ON pc.project_id = p.id
        LEFT JOIN LATERAL (
          SELECT id, status, commit_sha, commit_message
          FROM deployments d
          WHERE d.project_id = p.id
          ORDER BY d.seq DESC
          LIMIT 1
        ) ld ON TRUE
        WHERE p.slug = ${idOrSlug} AND p.user_id = ${userId}::uuid
        LIMIT 1
      `) as Record<string, unknown>[]);

  return rows[0] ?? null;
}

export async function getProjectEnvKeys(projectId: string): Promise<string[]> {
  const sql = getDb();
  const rows = (await sql`
    SELECT var_key FROM env_vars WHERE project_id = ${projectId}::uuid ORDER BY var_key ASC
  `) as { var_key: string }[];
  return rows.map((r) => r.var_key);
}

export async function getAuthenticatedWorkspaceUser(): Promise<WorkspaceUser> {
  await ensureSchema();
  const sessionUser = await getSessionUser();
  if (!sessionUser) {
    throw new AuthRequiredError();
  }
  return sessionUser;
}
