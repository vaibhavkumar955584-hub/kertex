import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";
import { runDeployment } from "@/lib/worker-engine";
import {
  apiError,
  findProjectRowForUser,
  getAuthenticatedWorkspaceUser,
  getProjectEnvKeys,
  handleRouteError,
  mapDeploymentRow,
} from "../../../_lib/helpers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureSchema();
    const { id } = await context.params;
    const user = await getAuthenticatedWorkspaceUser();
    const project = await findProjectRowForUser(id, user.id);
    if (!project) {
      return apiError("PROJECT_NOT_FOUND", `Project '${id}' was not found.`, 404);
    }

    const projectId = String(project.id);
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
      WHERE d.project_id = ${projectId}::uuid
      ORDER BY d.seq DESC
      LIMIT 50
    `) as Record<string, unknown>[];

    const envKeys = await getProjectEnvKeys(projectId);
    const deployments = rows.map((r) => mapDeploymentRow(r, [], envKeys));
    return NextResponse.json(deployments);
  } catch (err) {
    return handleRouteError(err, "Failed to list deployments");
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await ensureSchema();
    const { id } = await context.params;
    const user = await getAuthenticatedWorkspaceUser();
    const project = await findProjectRowForUser(id, user.id);
    if (!project) {
      return apiError("PROJECT_NOT_FOUND", `Project '${id}' was not found.`, 404);
    }

    let body: Record<string, unknown> = {};
    try {
      const text = await req.text();
      if (text.trim()) body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const projectId = String(project.id);
    const branch = String(body.branch ?? project.default_branch ?? "main").trim() || "main";
    const commitSha = body.commitSha ? String(body.commitSha).slice(0, 64) : null;
    const commitMessage = body.commitMessage ? String(body.commitMessage).slice(0, 500) : null;
    const triggerSource = String(body.triggerSource ?? "MANUAL").toUpperCase();

    const sql = getDb();
    const seqRows = (await sql`
      SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq
      FROM deployments
      WHERE project_id = ${projectId}::uuid
    `) as { next_seq: number | string }[];
    const nextSeq = Number(seqRows[0]?.next_seq ?? 1);

    const deploymentId = crypto.randomUUID();
    await sql`
      INSERT INTO deployments (
        id, project_id, seq, status, trigger_source, branch, commit_sha, commit_message
      )
      VALUES (
        ${deploymentId}::uuid, ${projectId}::uuid, ${nextSeq}, 'QUEUED',
        ${triggerSource}, ${branch}, ${commitSha}, ${commitMessage}
      )
    `;

    // Execute the real GitHub-backed worker inline so status, logs, warnings, and diagnosis are ready immediately.
    await runDeployment(deploymentId);

    const resultRows = (await sql`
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
      WHERE d.id = ${deploymentId}::uuid
      LIMIT 1
    `) as Record<string, unknown>[];

    const logRows = (await sql`
      SELECT message FROM build_logs
      WHERE deployment_id = ${deploymentId}::uuid
      ORDER BY line_number ASC
    `) as { message: string }[];

    const envKeys = await getProjectEnvKeys(projectId);
    const deployment = mapDeploymentRow(
      resultRows[0],
      logRows.map((l) => l.message),
      envKeys,
    );

    return NextResponse.json(deployment, { status: 201 });
  } catch (err) {
    return handleRouteError(err, "Failed to trigger deployment");
  }
}
