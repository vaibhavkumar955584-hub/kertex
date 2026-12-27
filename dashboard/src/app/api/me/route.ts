import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";
import { CSRF_COOKIE_NAME, getSessionUser, SESSION_COOKIE_NAME } from "@/lib/session";
import { apiError, handleRouteError } from "../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSchema();
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return NextResponse.json({ authenticated: false, user: null });
    }

    const sql = getDb();
    const projectRows = (await sql`
      SELECT COUNT(*)::int AS cnt FROM projects WHERE user_id = ${sessionUser.id}::uuid
    `) as { cnt: number }[];
    const deployRows = (await sql`
      SELECT COUNT(*)::int AS cnt
      FROM deployments d
      JOIN projects p ON p.id = d.project_id
      WHERE p.user_id = ${sessionUser.id}::uuid
    `) as { cnt: number }[];

    return NextResponse.json({
      ...sessionUser,
      authenticated: true,
      projectCount: projectRows[0]?.cnt ?? 0,
      deploymentCount: deployRows[0]?.cnt ?? 0,
    });
  } catch (err) {
    return handleRouteError(err, "Failed to load current user");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    await ensureSchema();
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return apiError("UNAUTHENTICATED", "Sign in to update your profile.", 401);
    }

    let body: { displayName?: unknown };
    try {
      body = (await req.json()) as { displayName?: unknown };
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const displayName = String(body.displayName ?? "").trim();
    if (!displayName || displayName.length > 80) {
      return apiError(
        "INVALID_DISPLAY_NAME",
        "Display name must be between 1 and 80 characters.",
        400,
      );
    }

    const sql = getDb();
    await sql`
      UPDATE users
      SET display_name = ${displayName},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${sessionUser.id}::uuid
    `;

    return NextResponse.json({
      ...sessionUser,
      displayName,
      authenticated: true,
    });
  } catch (err) {
    return handleRouteError(err, "Failed to update profile");
  }
}

export async function DELETE(req: NextRequest) {
  try {
    await ensureSchema();
    const sessionUser = await getSessionUser();
    if (!sessionUser) {
      return apiError("UNAUTHENTICATED", "Sign in to delete your account.", 401);
    }

    let body: { confirmLogin?: unknown };
    try {
      body = (await req.json()) as { confirmLogin?: unknown };
    } catch {
      return apiError("INVALID_JSON", "Request body must be valid JSON.", 400);
    }

    const confirmLogin = String(body.confirmLogin ?? "").trim().replace(/^@/, "");
    if (confirmLogin !== sessionUser.login) {
      return apiError(
        "CONFIRMATION_MISMATCH",
        `Type your exact username (${sessionUser.login}) to confirm deletion.`,
        400,
      );
    }

    const sql = getDb();
    await sql`DELETE FROM projects WHERE user_id = ${sessionUser.id}::uuid`;
    await sql`DELETE FROM cli_tokens WHERE user_id = ${sessionUser.id}::uuid`;
    await sql`DELETE FROM users WHERE id = ${sessionUser.id}::uuid`;

    const origin = new URL(req.url).origin;
    const isSecure = origin.startsWith("https://");
    const res = NextResponse.json({ ok: true });
    res.cookies.set(SESSION_COOKIE_NAME, "", {
      httpOnly: true,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    res.cookies.set(CSRF_COOKIE_NAME, "", {
      httpOnly: false,
      secure: isSecure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (err) {
    return handleRouteError(err, "Failed to delete account");
  }
}
