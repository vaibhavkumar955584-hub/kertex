import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";
import { attachSessionCookies, buildSafeLoginFromEmail } from "@/lib/session";
import { apiError } from "../../../_lib/helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim() || process.env.ENCRYPTION_KEY?.trim();

  if (!clientId || !clientSecret || !sessionSecret) {
    return apiError(
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google Sign-In is not configured on this server.",
      503,
    );
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code")?.trim();
  const state = url.searchParams.get("state")?.trim();
  const cookieState = req.cookies.get("kertex_google_state")?.value;

  if (!state || !cookieState) {
    return apiError("INVALID_OAUTH_STATE", "Invalid or expired Google OAuth state.", 403);
  }
  const a = Buffer.from(cookieState, "utf8");
  const b = Buffer.from(state, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return apiError("INVALID_OAUTH_STATE", "Invalid or expired Google OAuth state.", 403);
  }
  if (!code) {
    return apiError("MISSING_OAUTH_CODE", "Authorization code is required.", 400);
  }

  const origin = url.origin;
  const redirectUri =
    process.env.GOOGLE_CALLBACK_URL?.trim() || `${origin}/api/auth/google/callback`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    return apiError("GOOGLE_TOKEN_EXCHANGE_FAILED", "Google OAuth token exchange failed.", 401);
  }

  const userRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const googleUser = (await userRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  if (!googleUser.email || googleUser.email_verified === false) {
    return apiError(
      "GOOGLE_EMAIL_REQUIRED",
      "A verified Google email address is required to sign in.",
      401,
    );
  }

  await ensureSchema();
  const sql = getDb();
  const email = googleUser.email.toLowerCase();
  const displayName = googleUser.name?.trim() || email.split("@")[0];
  const avatarUrl = googleUser.picture?.trim() || null;

  const existingByEmail = (await sql`
    SELECT id, status FROM users WHERE LOWER(email) = ${email} LIMIT 1
  `) as { id: string; status: string }[];

  let userId: string;
  if (existingByEmail.length > 0) {
    if (String(existingByEmail[0].status).toUpperCase() === "SUSPENDED") {
      return apiError("USER_SUSPENDED", "Account is suspended.", 403);
    }
    userId = existingByEmail[0].id;
    await sql`
      UPDATE users
      SET display_name = ${displayName},
          avatar_url = ${avatarUrl},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${userId}::uuid
    `;
  } else {
    const baseLogin = buildSafeLoginFromEmail(email, displayName);
    const loginTaken = (await sql`
      SELECT id FROM users WHERE login = ${baseLogin} LIMIT 1
    `) as { id: string }[];
    const uniqueLogin =
      loginTaken.length === 0
        ? baseLogin
        : `${baseLogin}-${crypto.randomBytes(2).toString("hex")}`.slice(0, 63);

    const inserted = (await sql`
      INSERT INTO users (id, login, display_name, email, avatar_url, status)
      VALUES (
        ${crypto.randomUUID()}::uuid,
        ${uniqueLogin},
        ${displayName},
        ${email},
        ${avatarUrl},
        'ACTIVE'
      )
      RETURNING id
    `) as { id: string }[];
    userId = inserted[0].id;
  }

  const res = NextResponse.redirect(`${origin}/projects`);
  res.cookies.set("kertex_google_state", "", {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/google/callback",
    maxAge: 0,
  });
  attachSessionCookies(res, userId, origin);
  return res;
}
