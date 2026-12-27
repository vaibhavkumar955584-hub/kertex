import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { encryptValue } from "@/lib/crypto";
import { ensureSchema, getDb, isValidSlug, slugify } from "@/lib/db";
import {
  apiError,
  getAuthenticatedWorkspaceUser,
  handleRouteError,
  isSafeRelativeDir,
  mapProjectRow,
  normalizeRepoFullName,
} from "../_lib/helpers";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const ALLOWED_FRAMEWORKS = new Set(["VITE", "CRA", "ANGULAR", "ASTRO", "NEXT_EXPORT", "PLAIN_HTML"]);
const ALLOWED_PACKAGE_MANAGERS = new Set(["NPM", "PNPM", "YARN", "BUN"]);

export async function GET() {
  try {
    await ensureSchema();
    const user = await getAuthenticatedWorkspaceUser();
    const sql = getDb();

    const rows = (await sql`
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
      WHERE p.user_id = ${user.id}::uuid
      ORDER BY p.updated_at DESC
    `) as Record<string, unknown>[];

    const envRows = (await sql`
      SELECT ev.project_id, ev.var_key
      FROM env_vars ev
      JOIN projects p ON p.id = ev.project_id
      WHERE p.user_id = ${user.id}::uuid
      ORDER BY ev.var_key ASC
    `) as { project_id: string; var_key: string }[];

    const envByProject = new Map<string, string[]>();
    for (const row of envRows) {
      const list = envByProject.get(row.project_id) ?? [];
      list.push(row.var_key);
      envByProject.set(row.project_id, list);
    }

    const projects = rows.map((r) => mapProjectRow(r, envByProject.get(String(r.id)) ?? []));
    return NextResponse.json(projects);
  } catch (err) {
    return handleRouteError(err, "Failed to list projects");
  }
}

export async function POST(req: NextRequest) {
  try {
    await ensureSchema();
    const sessionUser = await getSessionUser();
    const user = sessionUser ?? (await getAuthenticatedWorkspaceUser());
    const sql = getDb();

    // Free policy: 1st project deploy is free; additional projects require Google or GitHub sign-in.
    if (!sessionUser) {
      const countRows = (await sql`
        SELECT COUNT(*)::int AS cnt FROM projects WHERE user_id = ${user.id}::uuid
      `) as { cnt: number }[];
      if ((countRows[0]?.cnt ?? 0) >= 1) {
        return apiError(
          "GITHUB_LOGIN_REQUIRED",
          "Your first project deploy is free. Sign in with Google or GitHub to deploy more projects.",
          401,
        );
      }
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const rawRepo = String(body.repoFullName ?? body.repoUrl ?? "").trim();
    const repoFullName = normalizeRepoFullName(rawRepo);
    if (!repoFullName) {
      return apiError(
        "INVALID_REPO",
        "Provide a valid GitHub repository ('owner/repo' or 'https://github.com/owner/repo').",
        400,
      );
    }

    const repoSlugFallback = slugify(repoFullName.split("/")[1] || "project");
    const slug = String(body.slug ?? body.name ?? repoSlugFallback).trim().toLowerCase();
    if (!isValidSlug(slug)) {
      return apiError(
        "INVALID_SLUG",
        "Project slug must be 2–63 lowercase letters, numbers, or hyphens (no leading/trailing/double hyphens, not reserved).",
        400,
      );
    }

    const existingSlug = (await sql`
      SELECT id FROM projects WHERE slug = ${slug} LIMIT 1
    `) as { id: string }[];
    if (existingSlug.length > 0) {
      return apiError("SLUG_TAKEN", `A project with slug '${slug}' already exists.`, 409);
    }

    const name = String(body.name ?? slug).trim().slice(0, 120) || slug;
    const repoUrl = `https://github.com/${repoFullName}`;
    const defaultBranch = String(body.defaultBranch ?? "main").trim() || "main";
    if (defaultBranch.length > 120 || /[\s\0\\]/.test(defaultBranch) || defaultBranch.includes("..")) {
      return apiError("INVALID_SETTING", "defaultBranch contains invalid characters.", 400);
    }
    const frameworkRaw = String(body.framework ?? "VITE").toUpperCase();
    const framework = ALLOWED_FRAMEWORKS.has(frameworkRaw) ? frameworkRaw : "VITE";
    const pmRaw = String(body.packageManager ?? "NPM").toUpperCase();
    const packageManager = ALLOWED_PACKAGE_MANAGERS.has(pmRaw) ? pmRaw : "NPM";
    const rootDir = String(body.rootDir ?? ".").trim() || ".";
    if (!isSafeRelativeDir(rootDir) || rootDir.length > 200) {
      return apiError("INVALID_SETTING", "rootDir must be a safe relative path without '..'.", 400);
    }
    const buildCmd = String(body.buildCmd ?? body.buildCommand ?? (framework === "PLAIN_HTML" ? "" : "npm run build"));
    if (buildCmd.length > 500 || buildCmd.includes("\0")) {
      return apiError("INVALID_SETTING", "buildCmd must be at most 500 characters.", 400);
    }
    const outputDir = String(body.outputDir ?? "dist").trim() || "dist";
    if (!isSafeRelativeDir(outputDir) || outputDir.length > 200) {
      return apiError("INVALID_SETTING", "outputDir must be a safe relative path without '..'.", 400);
    }
    const nodeVersion = String(body.nodeVersion ?? "22.x").trim() || "22.x";
    if (!/^\d{2}(?:\.\d+|x|\.x)$/.test(nodeVersion)) {
      return apiError("INVALID_SETTING", "nodeVersion must look like '22.x', '20.x', or '18.x'.", 400);
    }
    const autoDeploy = body.autoDeploy === undefined ? true : Boolean(body.autoDeploy);

    const projectId = crypto.randomUUID();
    const inserted = (await sql`
      INSERT INTO projects (
        id, user_id, name, slug, repo_full_name, repo_url, default_branch,
        framework, package_manager, root_dir, build_cmd, output_dir,
        node_version, auto_deploy
      )
      VALUES (
        ${projectId}::uuid, ${user.id}::uuid, ${name}, ${slug}, ${repoFullName},
        ${repoUrl}, ${defaultBranch}, ${framework}, ${packageManager},
        ${rootDir}, ${buildCmd}, ${outputDir}, ${nodeVersion}, ${autoDeploy}
      )
      RETURNING *
    `) as Record<string, unknown>[];

    // Optional initial env vars (object map or [{ key, value }] array)
    const envKeys: string[] = [];
    const rawEnv = body.envVars;
    const envEntries: [string, string][] = [];
    if (Array.isArray(rawEnv)) {
      for (const item of rawEnv) {
        if (item && typeof item === "object") {
          const rec = item as { key?: unknown; value?: unknown };
          const k = String(rec.key ?? "").trim();
          const v = String(rec.value ?? "");
          if (k) envEntries.push([k, v]);
        }
      }
    } else if (rawEnv && typeof rawEnv === "object") {
      for (const [k, v] of Object.entries(rawEnv as Record<string, unknown>)) {
        const key = k.trim();
        if (key && typeof v === "string") {
          envEntries.push([key, v]);
        }
      }
    }

    for (const [key, value] of envEntries) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      const { encryptedValue, ivBase64 } = encryptValue(value);
      await sql`
        INSERT INTO env_vars (id, project_id, var_key, encrypted_value, iv_base64)
        VALUES (${crypto.randomUUID()}::uuid, ${projectId}::uuid, ${key}, ${encryptedValue}, ${ivBase64})
        ON CONFLICT (project_id, var_key)
        DO UPDATE SET encrypted_value = EXCLUDED.encrypted_value,
                      iv_base64 = EXCLUDED.iv_base64,
                      updated_at = CURRENT_TIMESTAMP
      `;
      envKeys.push(key);
    }

    const project = mapProjectRow(inserted[0], envKeys);
    return NextResponse.json(project, { status: 201 });
  } catch (err) {
    return handleRouteError(err, "Failed to create project");
  }
}
