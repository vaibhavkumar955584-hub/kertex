import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";
import type {
  DeploymentStatus,
  ErrorDiagnosis,
  FrameworkType,
  PackageManager,
  PreDeployWarning,
} from "@/lib/types";
import {
  fetchGitHubRepo,
  fetchRepoTree,
  normalizeExternalHttpsUrl,
  resolveSitePreview,
  splitRepoFullName,
  type SitePreviewResolution,
} from "@/lib/worker-engine";
import {
  apiError,
  formatRelativeTime,
  handleRouteError,
  safeJsonParse,
} from "../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    await ensureSchema();
    const { slug: rawSlug } = await context.params;
    const slug = rawSlug.trim().toLowerCase();
    if (!slug) {
      return apiError("SITE_NOT_FOUND", "No deployment found for this slug.", 404);
    }

    const sql = getDb();
    const rows = (await sql`
      SELECT p.name,
             p.slug,
             p.repo_full_name,
             p.default_branch,
             p.framework,
             p.package_manager,
             p.root_dir,
             p.build_cmd,
             p.output_dir,
             p.node_version,
             p.updated_at,
             pc.deployment_id AS current_deployment_id,
             ld.id AS latest_deployment_id,
             ld.status AS latest_status,
             ld.branch AS latest_branch,
             ld.commit_sha AS latest_commit_sha,
             ld.commit_message AS latest_commit_message,
             ld.preview_url AS latest_preview_url,
             ld.warnings_json AS latest_warnings_json,
             ld.diagnosis_json AS latest_diagnosis_json,
             ld.finished_at AS latest_finished_at,
             ld.created_at AS latest_created_at
      FROM projects p
      LEFT JOIN project_current pc ON pc.project_id = p.id
      LEFT JOIN LATERAL (
        SELECT id, status, branch, commit_sha, commit_message, preview_url, warnings_json, diagnosis_json, finished_at, created_at
        FROM deployments d
        WHERE d.project_id = p.id
        ORDER BY d.seq DESC
        LIMIT 1
      ) ld ON TRUE
      WHERE LOWER(p.slug) = ${slug}
      LIMIT 1
    `) as Record<string, unknown>[];

    if (rows.length === 0) {
      return apiError("SITE_NOT_FOUND", "No deployment found for this slug.", 404);
    }

    const row = rows[0];
    const repoFullName = String(row.repo_full_name);
    const defaultBranch = String(row.default_branch ?? "main");
    const branch = String(row.latest_branch ?? defaultBranch);
    const outputDir = String(row.output_dir ?? "dist");
    const latestDeploymentId = row.latest_deployment_id
      ? String(row.latest_deployment_id)
      : row.current_deployment_id
        ? String(row.current_deployment_id)
        : null;

    let logCount = 0;
    if (latestDeploymentId) {
      const countRows = (await sql`
        SELECT COUNT(*)::int AS cnt
        FROM build_logs
        WHERE deployment_id = ${latestDeploymentId}::uuid
      `) as { cnt: number | string }[];
      logCount = Number(countRows[0]?.cnt ?? 0);
    }

    const warnings = safeJsonParse<PreDeployWarning[]>(row.latest_warnings_json, []);
    const diagnosis = safeJsonParse<ErrorDiagnosis | null>(row.latest_diagnosis_json, null);
    const latestStatus = (
      row.latest_status
        ? String(row.latest_status).toUpperCase()
        : row.current_deployment_id
          ? "READY"
          : "QUEUED"
    ) as DeploymentStatus;

    // Resolve live preview URL or static raw preview from DB, falling back to live GitHub lookup
    // so existing deployed projects work immediately without requiring a redeploy.
    let preview: SitePreviewResolution = {
      previewMode: "NONE",
      externalUrl: null,
      staticRoot: null,
    };

    const storedExternal = normalizeExternalHttpsUrl(
      row.latest_preview_url ? String(row.latest_preview_url) : null,
    );

    if (storedExternal) {
      preview = {
        previewMode: "EXTERNAL_LIVE",
        externalUrl: storedExternal,
        staticRoot: null,
      };
    } else {
      const parts = splitRepoFullName(repoFullName);
      if (parts) {
        try {
          const [repoRes, treeRes] = await Promise.all([
            fetchGitHubRepo(repoFullName),
            fetchRepoTree(parts.owner, parts.repo, branch),
          ]);
          const repoMeta = repoRes.ok ? repoRes.data : null;
          const treePaths = new Set<string>(
            treeRes.ok
              ? treeRes.tree.filter((e) => e.type === "blob").map((e) => e.path)
              : [],
          );
          preview = resolveSitePreview(repoMeta, treePaths, parts.owner, parts.repo, outputDir);
        } catch {
          preview = { previewMode: "NONE", externalUrl: null, staticRoot: null };
        }
      }
    }

    const staticEntryUrl =
      preview.previewMode === "STATIC_RAW"
        ? `/api/sites/${encodeURIComponent(String(row.slug))}/raw/index.html`
        : null;

    // Return ONLY safe public fields — never env vars, encrypted values, tokens, or emails.
    return NextResponse.json({
      name: String(row.name ?? row.slug),
      slug: String(row.slug),
      repoFullName,
      defaultBranch,
      framework: String(row.framework ?? "VITE") as FrameworkType,
      packageManager: String(row.package_manager ?? "NPM") as PackageManager,
      rootDir: String(row.root_dir ?? "."),
      buildCommand: row.build_cmd != null ? String(row.build_cmd) : "",
      outputDir,
      nodeVersion: String(row.node_version ?? "22.x"),
      latestStatus,
      latestCommitSha: row.latest_commit_sha ? String(row.latest_commit_sha).slice(0, 7) : "HEAD",
      latestCommitMessage: row.latest_commit_message ? String(row.latest_commit_message) : "",
      latestDeploymentId,
      updatedAt: formatRelativeTime(
        row.latest_finished_at ?? row.latest_created_at ?? row.updated_at,
      ),
      diagnosis,
      warnings,
      logCount,
      previewMode: preview.previewMode,
      externalUrl: preview.externalUrl,
      staticRoot: preview.staticRoot,
      staticEntryUrl,
    });
  } catch (err) {
    return handleRouteError(err, "Failed to load public site details");
  }
}
