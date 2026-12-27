import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";
import { attachSessionCookies } from "@/lib/session";

export const dynamic = "force-dynamic";

function redirectWithError(origin: string, code: string) {
  const res = NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(code)}`);
  res.cookies.set("kertex_oauth_state", "", {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/github/callback",
    maxAge: 0,
  });
  return res;
}

async function fetchPrimaryVerifiedEmail(accessToken: string): Promise<string | null> {
  try {
    const res = await fetch("https://api.github.com/user/emails", {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": "Kertex-App/1.0",
      },
    });
    if (!res.ok) return null;
    const emails = (await res.json()) as {
      email?: string;
      primary?: boolean;
      verified?: boolean;
    }[];
    const primary = emails.find((e) => e.primary && e.verified && e.email);
    const anyVerified = emails.find((e) => e.verified && e.email);
    return (primary?.email || anyVerified?.email || null)?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const origin = url.origin;

  const clientId = process.env.GITHUB_APP_CLIENT_ID?.trim();
  const clientSecret = process.env.GITHUB_APP_CLIENT_SECRET?.trim();
  const sessionSecret = process.env.SESSION_SECRET?.trim() || process.env.ENCRYPTION_KEY?.trim();

  if (!clientId || !clientSecret || !sessionSecret) {
    return redirectWithError(origin, "github_not_configured");
  }

  const code = url.searchParams.get("code")?.trim();
  const state = url.searchParams.get("state")?.trim();
  const cookieState = req.cookies.get("kertex_oauth_state")?.value;

  if (!state || !cookieState) {
    return redirectWithError(origin, "invalid_oauth_state");
  }
  const a = Buffer.from(cookieState, "utf8");
  const b = Buffer.from(state, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return redirectWithError(origin, "invalid_oauth_state");
  }
  if (!code) {
    return redirectWithError(origin, "missing_oauth_code");
  }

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
  if (!tokenRes.ok) {
    return redirectWithError(origin, "github_token_exchange_failed");
  }
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenJson.access_token) {
    return redirectWithError(origin, "github_token_exchange_failed");
  }

  const userRes = await fetch("https://api.github.com/user", {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${tokenJson.access_token}`,
      "User-Agent": "Kertex-App/1.0",
    },
  });
  if (!userRes.ok) {
    return redirectWithError(origin, "github_user_fetch_failed");
  }
  const ghUser = (await userRes.json()) as {
    id?: number;
    login?: string;
    name?: string | null;
    email?: string | null;
    avatar_url?: string | null;
  };
  if (!ghUser.id || !ghUser.login) {
    return redirectWithError(origin, "github_user_fetch_failed");
  }

  // Only trust verified emails from /user/emails (never ghUser.email from /user, which can be unverified).
  const email = await fetchPrimaryVerifiedEmail(tokenJson.access_token);
  const displayName = ghUser.name?.trim() || ghUser.login;
  const avatarUrl = ghUser.avatar_url?.trim() || null;

  await ensureSchema();
  const sql = getDb();

  // 1. Match by github_id first
  const byGithubId = (await sql`
    SELECT id, status FROM users WHERE github_id = ${ghUser.id} LIMIT 1
  `) as { id: string; status: string }[];

  let userId: string | null = null;

  if (byGithubId.length > 0) {
    if (String(byGithubId[0].status).toUpperCase() === "SUSPENDED") {
      return redirectWithError(origin, "suspended");
    }
    userId = byGithubId[0].id;
    await sql`
      UPDATE users
      SET display_name = ${displayName},
          email = COALESCE(${email}, email),
          avatar_url = ${avatarUrl},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${userId}::uuid
    `;
  } else if (email) {
    // 2. Link to existing account with the same verified email (e.g. Google Sign-In user)
    const byEmail = (await sql`
      SELECT id, status FROM users WHERE LOWER(email) = ${email} LIMIT 1
    `) as { id: string; status: string }[];
    if (byEmail.length > 0) {
      if (String(byEmail[0].status).toUpperCase() === "SUSPENDED") {
        return redirectWithError(origin, "suspended");
      }
      userId = byEmail[0].id;
      await sql`
        UPDATE users
        SET github_id = ${ghUser.id},
            display_name = COALESCE(${displayName}, display_name),
            avatar_url = COALESCE(${avatarUrl}, avatar_url),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ${userId}::uuid
      `;
    }
  }

  if (!userId) {
    // 3. Create new user, avoiding collisions on login
    const baseLogin = ghUser.login.toLowerCase().slice(0, 56);
    const loginTaken = (await sql`
      SELECT id FROM users WHERE LOWER(login) = ${baseLogin} LIMIT 1
    `) as { id: string }[];
    const uniqueLogin =
      loginTaken.length === 0
        ? baseLogin
        : `${baseLogin}-${crypto.randomBytes(2).toString("hex")}`.slice(0, 63);

    const inserted = (await sql`
      INSERT INTO users (id, github_id, login, display_name, email, avatar_url, status)
      VALUES (
        ${crypto.randomUUID()}::uuid,
        ${ghUser.id},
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
  res.cookies.set("kertex_oauth_state", "", {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/api/auth/github/callback",
    maxAge: 0,
  });
  attachSessionCookies(res, userId, origin);
  return res;
}
