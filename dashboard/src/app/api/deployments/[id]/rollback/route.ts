import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb, isUuid } from "@/lib/db";
import {
  apiError,
  getAuthenticatedWorkspaceUser,
  getProjectEnvKeys,
  handleRouteError,
  mapDeploymentRow,
} from "../../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureSchema();
    const { id } = await context.params;
    if (!isUuid(id)) {
      return apiError("DEPLOYMENT_NOT_FOUND", `Deployment '${id}' was not found.`, 404);
    }

    const user = await getAuthenticatedWorkspaceUser();
    const sql = getDb();

    const rows = (await sql`
      SELECT d.id, d.project_id, d.seq, d.status
      FROM deployments d
      JOIN projects p ON p.id = d.project_id
      WHERE d.id = ${id}::uuid AND p.user_id = ${user.id}::uuid
      LIMIT 1
    `) as { id: string; project_id: string; seq: number | string; status: string }[];

    if (rows.length === 0) {
      return apiError("DEPLOYMENT_NOT_FOUND", `Deployment '${id}' was not found.`, 404);
    }

    const target = rows[0];
    if (target.status !== "READY") {
      return apiError(
        "INVALID_ROLLBACK_TARGET",
        `Only READY deployments can be rolled back to (current status: ${target.status}).`,
        409,
      );
    }

    await sql`
      INSERT INTO project_current (project_id, deployment_id, seq, pinned, updated_at)
      VALUES (${target.project_id}::uuid, ${target.id}::uuid, ${Number(target.seq)}, TRUE, CURRENT_TIMESTAMP)
      ON CONFLICT (project_id)
      DO UPDATE SET deployment_id = EXCLUDED.deployment_id,
                    seq = EXCLUDED.seq,
                    pinned = TRUE,
                    updated_at = CURRENT_TIMESTAMP
    `;

    const updatedRows = (await sql`
      SELECT d.*,
             p.slug AS project_slug,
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
      WHERE d.id = ${target.id}::uuid
      LIMIT 1
    `) as Record<string, unknown>[];

    const logRows = (await sql`
      SELECT message FROM build_logs WHERE deployment_id = ${target.id}::uuid ORDER BY line_number ASC
    `) as { message: string }[];

    const envKeys = await getProjectEnvKeys(target.project_id);
    return NextResponse.json(
      mapDeploymentRow(
        updatedRows[0],
        logRows.map((l) => l.message),
        envKeys,
      ),
    );
  } catch (err) {
    return handleRouteError(err, "Failed to roll back deployment");
  }
}
