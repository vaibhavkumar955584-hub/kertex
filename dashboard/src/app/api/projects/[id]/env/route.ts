import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { encryptValue, maskEnvValue } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import type { EnvVarEntry } from "@/lib/types";
import {
  apiError,
  findProjectRowForUser,
  formatRelativeTime,
  getAuthenticatedWorkspaceUser,
  handleRouteError,
} from "../../../_lib/helpers";

export const dynamic = "force-dynamic";

async function listMaskedEnvVars(projectId: string): Promise<EnvVarEntry[]> {
  const sql = getDb();
  const rows = (await sql`
    SELECT var_key, updated_at
    FROM env_vars
    WHERE project_id = ${projectId}::uuid
    ORDER BY var_key ASC
  `) as { var_key: string; updated_at: unknown }[];

  return rows.map((r) => ({
    key: r.var_key,
    isSet: true,
    maskedValue: maskEnvValue(),
    updatedAt: formatRelativeTime(r.updated_at),
  }));
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const user = await getAuthenticatedWorkspaceUser();
    const project = await findProjectRowForUser(id, user.id);
    if (!project) {
      return apiError("PROJECT_NOT_FOUND", `Project '${id}' was not found.`, 404);
    }

    const vars = await listMaskedEnvVars(String(project.id));
    return NextResponse.json(vars);
  } catch (err) {
    return handleRouteError(err, "Failed to list environment variables");
  }
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const user = await getAuthenticatedWorkspaceUser();
    const project = await findProjectRowForUser(id, user.id);
    if (!project) {
      return apiError("PROJECT_NOT_FOUND", `Project '${id}' was not found.`, 404);
    }

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const projectId = String(project.id);
    const sql = getDb();

    // Support both { variables: { KEY: "val" } } and { vars: [{ key, value }] } or direct array
    const entries: [string, string][] = [];
    const source = body.variables ?? body.vars ?? body;
    if (Array.isArray(source)) {
      for (const item of source) {
        if (item && typeof item === "object") {
          const rec = item as { key?: unknown; value?: unknown };
          const key = String(rec.key ?? "").trim();
          if (key && typeof rec.value === "string") {
            entries.push([key, rec.value]);
          }
        }
      }
    } else if (source && typeof source === "object") {
      for (const [k, v] of Object.entries(source as Record<string, unknown>)) {
        const key = k.trim();
        if (key && typeof v === "string") {
          entries.push([key, v]);
        }
      }
    }

    for (const [key, value] of entries) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        return apiError(
          "INVALID_ENV_KEY",
          `Environment variable key '${key}' must contain only letters, numbers, and underscores.`,
          400,
        );
      }
      const { encryptedValue, ivBase64 } = encryptValue(value);
      await sql`
        INSERT INTO env_vars (id, project_id, var_key, encrypted_value, iv_base64)
        VALUES (${crypto.randomUUID()}::uuid, ${projectId}::uuid, ${key}, ${encryptedValue}, ${ivBase64})
        ON CONFLICT (project_id, var_key)
        DO UPDATE SET encrypted_value = EXCLUDED.encrypted_value,
                      iv_base64 = EXCLUDED.iv_base64,
                      updated_at = CURRENT_TIMESTAMP
      `;
    }

    const updated = await listMaskedEnvVars(projectId);
    return NextResponse.json(updated);
  } catch (err) {
    return handleRouteError(err, "Failed to update environment variables");
  }
}
