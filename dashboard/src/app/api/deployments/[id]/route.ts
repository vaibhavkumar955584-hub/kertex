import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb, isUuid } from "@/lib/db";
import {
  apiError,
  getAuthenticatedWorkspaceUser,
  getProjectEnvKeys,
  handleRouteError,
  mapDeploymentRow,
} from "../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(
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
      WHERE d.id = ${id}::uuid AND p.user_id = ${user.id}::uuid
      LIMIT 1
    `) as Record<string, unknown>[];

    if (rows.length === 0) {
      return apiError("DEPLOYMENT_NOT_FOUND", `Deployment '${id}' was not found.`, 404);
    }

    const logRows = (await sql`
      SELECT message FROM build_logs
      WHERE deployment_id = ${id}::uuid
      ORDER BY line_number ASC
    `) as { message: string }[];

    const envKeys = await getProjectEnvKeys(String(rows[0].project_id));
    const deployment = mapDeploymentRow(
      rows[0],
      logRows.map((l) => l.message),
      envKeys,
    );
    return NextResponse.json(deployment);
  } catch (err) {
    return handleRouteError(err, "Failed to load deployment");
  }
}
