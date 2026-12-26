import crypto from "crypto";
import { NextResponse } from "next/server";
import { generateOpaqueToken, generateUserCode } from "@/lib/crypto";
import { ensureSchema, getDb } from "@/lib/db";
import { handleRouteError } from "../../_lib/helpers";

export const dynamic = "force-dynamic";

const EXPIRES_IN_SECONDS = 600; // 10 minutes

export async function POST() {
  try {
    await ensureSchema();
    const sql = getDb();
    const deviceCode = generateOpaqueToken("ktx_dev_");
    const userCode = generateUserCode();
    const expiresAt = new Date(Date.now() + EXPIRES_IN_SECONDS * 1000).toISOString();

    await sql`
      INSERT INTO device_codes (id, device_code, user_code, status, expires_at)
      VALUES (${crypto.randomUUID()}::uuid, ${deviceCode}, ${userCode}, 'PENDING', ${expiresAt}::timestamp)
    `;

    return NextResponse.json(
      {
        deviceCode,
        userCode,
        verificationUri: "/cli/approve",
        expiresIn: EXPIRES_IN_SECONDS,
        interval: 3,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleRouteError(err, "Failed to create CLI device code");
  }
}
