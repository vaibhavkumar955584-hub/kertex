import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  apiError,
  findProjectRowForUser,
  getAuthenticatedWorkspaceUser,
  getProjectEnvKeys,
  handleRouteError,
  isSafeRelativeDir,
  mapProjectRow,
} from "../../_lib/helpers";

export const dynamic = "force-dynamic";

const ALLOWED_FRAMEWORKS = new Set(["VITE", "CRA", "ANGULAR", "ASTRO", "NEXT_EXPORT", "PLAIN_HTML"]);
const ALLOWED_PACKAGE_MANAGERS = new Set(["NPM", "PNPM", "YARN", "BUN"]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const user = await getAuthenticatedWorkspaceUser();
    const row = await findProjectRowForUser(id, user.id);
    if (!row) {
      return apiError("PROJECT_NOT_FOUND", `Project '${id}' was not found.`, 404);
    }
    const envKeys = await getProjectEnvKeys(String(row.id));
    return NextResponse.json(mapProjectRow(row, envKeys));
  } catch (err) {
    return handleRouteError(err, "Failed to load project");
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const user = await getAuthenticatedWorkspaceUser();
    const existing = await findProjectRowForUser(id, user.id);
    if (!existing) {
      return apiError("PROJECT_NOT_FOUND", `Project '${id}' was not found.`, 404);
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const projectId = String(existing.id);
    const frameworkCandidate =
      body.framework !== undefined ? String(body.framework).toUpperCase() : String(existing.framework);
    const framework = ALLOWED_FRAMEWORKS.has(frameworkCandidate)
      ? frameworkCandidate
      : String(existing.framework);

    const pmCandidate =
      body.packageManager !== undefined
        ? String(body.packageManager).toUpperCase()
        : String(existing.package_manager);
    const packageManager = ALLOWED_PACKAGE_MANAGERS.has(pmCandidate)
      ? pmCandidate
      : String(existing.package_manager);

    const rootDir =
      body.rootDir !== undefined ? String(body.rootDir).trim() || "." : String(existing.root_dir ?? ".");
    if (!isSafeRelativeDir(rootDir) || rootDir.length > 200) {
      return apiError("INVALID_SETTING", "rootDir must be a safe relative path without '..'.", 400);
    }

    const buildCmd =
      body.buildCmd !== undefined
        ? String(body.buildCmd)
        : body.buildCommand !== undefined
          ? String(body.buildCommand)
          : String(existing.build_cmd ?? "");
    if (buildCmd.length > 500 || buildCmd.includes("\0")) {
      return apiError("INVALID_SETTING", "buildCmd must be at most 500 characters.", 400);
    }

    const outputDir =
      body.outputDir !== undefined
        ? String(body.outputDir).trim() || "dist"
        : String(existing.output_dir ?? "dist");
    if (!isSafeRelativeDir(outputDir) || outputDir.length > 200) {
      return apiError("INVALID_SETTING", "outputDir must be a safe relative path without '..'.", 400);
    }

    const nodeVersion =
      body.nodeVersion !== undefined
        ? String(body.nodeVersion).trim() || "22.x"
        : String(existing.node_version ?? "22.x");
    if (!/^\d{2}(?:\.\d+|x|\.x)$/.test(nodeVersion)) {
      return apiError("INVALID_SETTING", "nodeVersion must look like '22.x', '20.x', or '18.x'.", 400);
    }

    const autoDeploy =
      body.autoDeploy !== undefined ? Boolean(body.autoDeploy) : Boolean(existing.auto_deploy);
    const defaultBranch =
      body.defaultBranch !== undefined
        ? String(body.defaultBranch).trim() || "main"
        : String(existing.default_branch ?? "main");
    if (defaultBranch.length > 120 || /[\s\0\\]/.test(defaultBranch) || defaultBranch.includes("..")) {
      return apiError("INVALID_SETTING", "defaultBranch contains invalid characters.", 400);
    }

    const sql = getDb();
    await sql`
      UPDATE projects
      SET framework = ${framework},
          package_manager = ${packageManager},
          root_dir = ${rootDir},
          build_cmd = ${buildCmd},
          output_dir = ${outputDir},
          node_version = ${nodeVersion},
          auto_deploy = ${autoDeploy},
          default_branch = ${defaultBranch},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${projectId}::uuid AND user_id = ${user.id}::uuid
    `;

    const updated = await findProjectRowForUser(projectId, user.id);
    const envKeys = await getProjectEnvKeys(projectId);
    return NextResponse.json(mapProjectRow(updated ?? existing, envKeys));
  } catch (err) {
    return handleRouteError(err, "Failed to update project");
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const user = await getAuthenticatedWorkspaceUser();
    const existing = await findProjectRowForUser(id, user.id);
    if (!existing) {
      return apiError("PROJECT_NOT_FOUND", `Project '${id}' was not found.`, 404);
    }

    const sql = getDb();
    await sql`
      DELETE FROM projects WHERE id = ${String(existing.id)}::uuid AND user_id = ${user.id}::uuid
    `;
    return new NextResponse(null, { status: 204 });
  } catch (err) {
    return handleRouteError(err, "Failed to delete project");
  }
}
