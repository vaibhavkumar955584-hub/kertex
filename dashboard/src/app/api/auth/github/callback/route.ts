import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { apiError } from "../../../_lib/helpers";

export const dynamic = "force-dynamic";

function signSession(userId: string, secret: string): string {
  const exp = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
  const payload = `${userId}.${exp}`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export async function GET(req: NextRequest) {
  const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim() || process.env.ENCRYPTION_KEY?.trim();

  if (!clientId || !clientSecret || !sessionSecret) {
    return apiError(
      "GITHUB_OAUTH_NOT_CONFIGURED",
      "GitHub OAuth is not configured on this server.",
      503,
    );
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code")?.trim();
  const state = url.searchParams.get("state")?.trim();
  const cookieState = req.cookies.get("kertex_oauth_state")?.value;

  if (!state || !cookieState) {
    return apiError("INVALID_OAUTH_STATE", "Invalid or expired OAuth state.", 403);
  }
  const a = Buffer.from(cookieState, "utf8");
  const b = Buffer.from(state, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return apiError("INVALID_OAUTH_STATE", "Invalid or expired OAuth state.", 403);
  }
  if (!code) {
    return apiError("MISSING_OAUTH_CODE", "Authorization code is required.", 400);
  }

  const origin = url.origin;
  const callbackUrl = process.env.GITHUB_CALLBACK_URL?.trim() || `${origin}/api/auth/github/callback`;

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: callbackUrl,
    }),
  });
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    return apiError("GITHUB_TOKEN_EXCHANGE_FAILED", "GitHub OAuth exchange failed.", 401);
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${tokenJson.access_token}`,
      "User-Agent": "Kertex-App/1.0",
    },
  });
  const ghUser = (await userRes.json()) as {
    id?: number;
    login?: string;
    name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
  };
  if (!ghUser.id || !ghUser.login) {
    return apiError("GITHUB_USER_FETCH_FAILED", "Could not fetch GitHub profile.", 401);
  }

  const sql = getDb();
  const rows = (await sql`
    INSERT INTO users (id, github_id, login, display_name, email, avatar_url, status)
    VALUES (
      ${crypto.randomUUID()}::uuid,
      ${ghUser.id},
      ${ghUser.login},
      ${ghUser.name || ghUser.login},
      ${ghUser.email || null},
      ${ghUser.avatar_url || null},
      'ACTIVE'
    )
    ON CONFLICT (login) DO UPDATE SET
      github_id = EXCLUDED.github_id,
      display_name = EXCLUDED.display_name,
      email = EXCLUDED.email,
      avatar_url = EXCLUDED.avatar_url,
      updated_at = CURRENT_TIMESTAMP
    RETURNING id, status
  `) as { id: string; status: string }[];

  if (rows[0].status === "SUSPENDED") {
    return apiError("USER_SUSPENDED", "Account is suspended.", 403);
  }

  const sessionToken = signSession(rows[0].id, sessionSecret);
  const csrfToken = crypto.randomBytes(24).toString("base64url");
  const isSecure = origin.startsWith("https://");

  const res = NextResponse.redirect(`${origin}/projects`);
  res.cookies.set("kertex_oauth_state", "", {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/api/auth/github/callback",
    maxAge: 0,
  });
  res.cookies.set("kertex_session", sessionToken, {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  res.cookies.set("kertex_csrf", csrfToken, {
    httpOnly: false,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 3600,
  });
  return res;
}
