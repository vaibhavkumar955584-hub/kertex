import { NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";
import type { CliToken } from "@/lib/types";
import {
  formatRelativeTime,
  getAuthenticatedWorkspaceUser,
  handleRouteError,
} from "../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSchema();
    const user = await getAuthenticatedWorkspaceUser();
    const sql = getDb();

    const rows = (await sql`
      SELECT id, name, token_prefix, created_at, last_used_at
      FROM cli_tokens
      WHERE user_id = ${user.id}::uuid AND revoked_at IS NULL
      ORDER BY created_at DESC
    `) as {
      id: string;
      name: string;
      token_prefix: string;
      created_at: unknown;
      last_used_at: unknown;
    }[];

    const tokens: CliToken[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      prefix: r.token_prefix,
      scopes: ["deploy:write", "projects:read", "logs:read"],
      createdAt: String(r.created_at).slice(0, 10),
      lastUsedAt: r.last_used_at ? formatRelativeTime(r.last_used_at) : null,
    }));

    return NextResponse.json(tokens);
  } catch (err) {
    return handleRouteError(err, "Failed to list CLI tokens");
  }
}
