import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { encryptValue, generateOpaqueToken, hashToken } from "@/lib/crypto";
import { ensureSchema, getDb } from "@/lib/db";
import { apiError, getAuthenticatedWorkspaceUser, handleRouteError } from "../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureSchema();
    const user = await getAuthenticatedWorkspaceUser();

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const userCode = String(body.userCode ?? body.user_code ?? "").trim().toUpperCase();
    const approve = body.approve !== false;
    const tokenName = String(body.name ?? "Kertex CLI").trim().slice(0, 120) || "Kertex CLI";

    if (!userCode) {
      return apiError("MISSING_USER_CODE", "userCode is required.", 400);
    }

    const sql = getDb();
    const rows = (await sql`
      SELECT id, status, expires_at
      FROM device_codes
      WHERE UPPER(user_code) = ${userCode}
      LIMIT 1
    `) as { id: string; status: string; expires_at: unknown }[];

    if (rows.length === 0) {
      return apiError("INVALID_USER_CODE", `Device code '${userCode}' was not found.`, 404);
    }

    const row = rows[0];
    const expiresAt = new Date(String(row.expires_at)).getTime();
    if (!Number.isNaN(expiresAt) && Date.now() > expiresAt) {
      return apiError("EXPIRED_USER_CODE", "This device code has expired.", 410);
    }

    if (row.status !== "PENDING") {
      return apiError("ALREADY_HANDLED", `Device code is already ${row.status}.`, 409);
    }

    if (!approve) {
      await sql`
        UPDATE device_codes
        SET status = 'DENIED', user_id = ${user.id}::uuid
        WHERE id = ${row.id}::uuid
      `;
      return NextResponse.json({ ok: true, status: "DENIED" });
    }

    const rawToken = generateOpaqueToken("ktx_live_");
    const tokenPrefix = `${rawToken.slice(0, 13)}…`;
    const tokenHash = hashToken(rawToken);

    await sql`
      INSERT INTO cli_tokens (id, user_id, name, token_prefix, token_hash)
      VALUES (${crypto.randomUUID()}::uuid, ${user.id}::uuid, ${tokenName}, ${tokenPrefix}, ${tokenHash})
    `;

    const { encryptedValue, ivBase64 } = encryptValue(rawToken);
    const storedToken = `${ivBase64}:${encryptedValue}`;

    await sql`
      UPDATE device_codes
      SET status = 'APPROVED',
          user_id = ${user.id}::uuid,
          issued_token = ${storedToken}
      WHERE id = ${row.id}::uuid
    `;

    return NextResponse.json({ ok: true, status: "APPROVED", tokenPrefix });
  } catch (err) {
    return handleRouteError(err, "Failed to approve CLI login");
  }
}
