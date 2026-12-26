import { NextRequest, NextResponse } from "next/server";
import { decryptValue } from "@/lib/crypto";
import { ensureSchema, getDb, isUuid } from "@/lib/db";
import { buildErrorReport } from "@/lib/worker-engine";
import {
  apiError,
  getAuthenticatedWorkspaceUser,
  getProjectEnvKeys,
  handleRouteError,
  mapDeploymentRow,
  mapProjectRow,
} from "../../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureSchema();
    const { id } = await context.params;
    if (!isUuid(id)) {
      return apiError("DEPLOYMENT_NOT_FOUND", `Deployment '${id}' was not found.`, 404);
    }

    const formatParam = (req.nextUrl.searchParams.get("format") || "md").toLowerCase();
    const format: "md" | "json" = formatParam === "json" ? "json" : "md";

    const user = await getAuthenticatedWorkspaceUser();
    const sql = getDb();

    const rows = (await sql`
      SELECT d.*,
             p.slug AS project_slug,
             p.repo_full_name,
             p.default_branch,
             p.auto_deploy,
             p.updated_at AS project_updated_at,
             p.framework,
             p.package_manager,
             p.root_dir,
             p.build_cmd,
             p.output_dir,
             p.node_version,
             pc.deployment_id AS current_deployment_id,
             pc.pinned AS current_pinned
      FROM deployments d
      JOIN projects p ON p.id = d.project_id
      LEFT JOIN project_current pc ON pc.project_id = d.project_id
      WHERE d.id = ${id}::uuid AND p.user_id = ${user.id}::uuid
      LIMIT 1
    `) as Record<string, unknown>[];

    if (rows.length === 0) {
      return apiError("DEPLOYMENT_NOT_FOUND", `Deployment '${id}' was not found.`, 404);
    }

    const row = rows[0];
    const projectId = String(row.project_id);

    const logRows = (await sql`
      SELECT message FROM build_logs
      WHERE deployment_id = ${id}::uuid
      ORDER BY line_number ASC
    `) as { message: string }[];

    // Load project env vars ONLY to redact their plaintext values from the exported report.
    const secretMap: Record<string, string> = {};
    const envRows = (await sql`
      SELECT var_key, encrypted_value, iv_base64 FROM env_vars WHERE project_id = ${projectId}::uuid
    `) as { var_key: string; encrypted_value: string; iv_base64: string }[];
    for (const ev of envRows) {
      try {
        secretMap[ev.var_key] = decryptValue(ev.encrypted_value, ev.iv_base64);
      } catch {
        // ignore undecryptable row
      }
    }

    const envKeys = await getProjectEnvKeys(projectId);
    const deployment = mapDeploymentRow(
      row,
      logRows.map((l) => l.message),
      envKeys,
    );
    const project = mapProjectRow(
      {
        id: projectId,
        slug: row.project_slug,
        repo_full_name: row.repo_full_name,
        default_branch: row.default_branch,
        framework: row.framework,
        package_manager: row.package_manager,
        root_dir: row.root_dir,
        build_cmd: row.build_cmd,
        output_dir: row.output_dir,
        node_version: row.node_version,
        auto_deploy: row.auto_deploy,
        updated_at: row.project_updated_at,
        current_deployment_id: row.current_deployment_id,
        pinned: row.current_pinned,
      },
      envKeys,
    );

    const report = buildErrorReport(
      deployment,
      project,
      logRows.map((l) => l.message),
      format,
      secretMap,
    );

    const slug = project.slug || "deployment";
    const shortId = deployment.id.slice(0, 8);

    return new NextResponse(report, {
      status: 200,
      headers: {
        "Content-Type":
          format === "json"
            ? "application/json; charset=utf-8"
            : "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="kertex-error-${slug}-${shortId}.${format}"`,
      },
    });
  } catch (err) {
    return handleRouteError(err, "Failed to generate error report");
  }
}
