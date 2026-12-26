import { NextRequest, NextResponse } from "next/server";
import { decryptValue } from "@/lib/crypto";
import { ensureSchema, getDb } from "@/lib/db";
import { apiError, handleRouteError } from "../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    await ensureSchema();
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const deviceCode = String(body.deviceCode ?? body.device_code ?? "").trim();
    if (!deviceCode) {
      return apiError("MISSING_DEVICE_CODE", "deviceCode is required.", 400);
    }

    const sql = getDb();
    const rows = (await sql`
      SELECT id, status, issued_token, expires_at
      FROM device_codes
      WHERE device_code = ${deviceCode}
      LIMIT 1
    `) as { id: string; status: string; issued_token: string | null; expires_at: unknown }[];

    if (rows.length === 0) {
      return apiError("INVALID_DEVICE_CODE", "Device code not found.", 404);
    }

    const row = rows[0];
    const expiresAt = new Date(String(row.expires_at)).getTime();
    if (!Number.isNaN(expiresAt) && Date.now() > expiresAt) {
      return apiError("EXPIRED_DEVICE_CODE", "Device code has expired. Start a new login.", 410);
    }

    if (row.status === "PENDING") {
      return NextResponse.json(
        { status: "PENDING", error: "authorization_pending" },
        { status: 202 },
      );
    }

    if (row.status === "DENIED") {
      return apiError("ACCESS_DENIED", "CLI login was denied by the user.", 403);
    }

    if (row.status === "APPROVED" && row.issued_token) {
      // Clear issued_token immediately upon exchange so it can only be returned once.
      const consumed = (await sql`
        UPDATE device_codes
        SET status = 'CONSUMED', issued_token = NULL
        WHERE id = ${row.id}::uuid AND status = 'APPROVED' AND issued_token IS NOT NULL
        RETURNING issued_token
      `) as { issued_token: string | null }[];
      if (consumed.length === 0) {
        return apiError("TOKEN_ALREADY_CONSUMED", "This device code has already been exchanged.", 409);
      }

      const rawStored = row.issued_token;
      let accessToken = rawStored;
      const sepIdx = rawStored.indexOf(":");
      if (sepIdx > 0) {
        const ivBase64 = rawStored.slice(0, sepIdx);
        const encryptedValue = rawStored.slice(sepIdx + 1);
        accessToken = decryptValue(encryptedValue, ivBase64);
      }

      return NextResponse.json({
        status: "APPROVED",
        accessToken,
        tokenType: "Bearer",
      });
    }

    return apiError("TOKEN_ALREADY_CONSUMED", "This device code has already been exchanged.", 409);
  } catch (err) {
    return handleRouteError(err, "Failed to exchange device code");
  }
}
