import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sql = getDb();
    await sql`SELECT 1`;
    return NextResponse.json({ ok: true, database: "connected" });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Database health check failed";
    return NextResponse.json(
      { ok: false, database: "disconnected", code: "DB_UNAVAILABLE", message },
      { status: 503 },
    );
  }
}
