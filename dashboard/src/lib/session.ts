import crypto from "crypto";
import { cookies } from "next/headers";
import { ensureSchema, getDb, type WorkspaceUser } from "@/lib/db";

export const SESSION_COOKIE_NAME = "kertex_session";
export const CSRF_COOKIE_NAME = "kertex_csrf";
const SESSION_TTL_SECONDS = 7 * 24 * 3600;

function getSessionSecret(): string | null {
  return process.env.SESSION_SECRET?.trim() || process.env.ENCRYPTION_KEY?.trim() || null;
}

export function signSessionToken(userId: string): string {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("SESSION_SECRET or ENCRYPTION_KEY must be configured to sign sessions.");
  }
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `${userId}.${exp}`;
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  const secret = getSessionSecret();
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  if (!userId || !expStr || !sig) return null;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
    return null;
  }
  const payload = `${userId}.${expStr}`;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(sig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp <= Math.floor(Date.now() / 1000)) return null;
  return userId;
}

export async function getSessionUser(): Promise<WorkspaceUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const userId = verifySessionToken(token);
    if (!userId) return null;

    await ensureSchema();
    const sql = getDb();
    const rows = (await sql`
      SELECT id, github_id, login, display_name, email, avatar_url, status
      FROM users
      WHERE id = ${userId}::uuid
      LIMIT 1
    `) as Record<string, unknown>[];

    if (rows.length === 0) return null;
    const u = rows[0];
    if (String(u.status ?? "ACTIVE").toUpperCase() === "SUSPENDED") return null;

    return {
      id: String(u.id),
      githubId: u.github_id != null ? Number(u.github_id) : null,
      login: String(u.login),
      displayName: String(u.display_name ?? u.login),
      email: u.email != null ? String(u.email) : null,
      avatarUrl: u.avatar_url != null ? String(u.avatar_url) : null,
      status: String(u.status ?? "ACTIVE"),
    };
  } catch {
    return null;
  }
}

export function attachSessionCookies(
  res: { cookies: { set: (name: string, value: string, options: Record<string, unknown>) => void } },
  userId: string,
  origin: string,
): void {
  const sessionToken = signSessionToken(userId);
  const csrfToken = crypto.randomBytes(24).toString("base64url");
  const isSecure = origin.startsWith("https://");

  res.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  res.cookies.set(CSRF_COOKIE_NAME, csrfToken, {
    httpOnly: false,
    secure: isSecure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function buildSafeLoginFromEmail(email: string, fallbackName?: string | null): string {
  const base = (email.split("@")[0] || fallbackName || "user")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  return base || "user";
}
