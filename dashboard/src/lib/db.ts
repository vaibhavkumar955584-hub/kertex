import { neon } from "@neondatabase/serverless";

export type SqlClient = ReturnType<typeof neon>;

export interface WorkspaceUser {
  id: string;
  githubId: number | null;
  login: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  status: string;
}

const RESERVED_SLUGS = new Set([
  "api",
  "www",
  "app",
  "admin",
  "kertex",
  "static",
  "assets",
  "auth",
  "login",
  "logout",
  "dashboard",
  "health",
  "status",
  "docs",
  "new",
  "projects",
  "deployments",
  "settings",
  "cli",
  "webhooks",
]);

const DEFAULT_WORKSPACE_USER_ID = "00000000-0000-4000-8000-000000000001";
const DEFAULT_WORKSPACE_LOGIN = process.env.KERTEX_WORKSPACE_LOGIN?.trim() || "workspace";

let cachedSql: SqlClient | null = null;
let cachedUrl: string | null = null;
let schemaReadyPromise: Promise<void> | null = null;

export function getDb(): SqlClient {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error("DATABASE_URL environment variable is not configured.");
  }
  if (!cachedSql || cachedUrl !== url) {
    cachedSql = neon(url);
    cachedUrl = url;
    schemaReadyPromise = null;
  }
  return cachedSql;
}

export async function ensureSchema(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const sql = getDb();
      // Ensure diagnosis_json exists on deployments for structured ErrorExplainer output.
      await sql`ALTER TABLE deployments ADD COLUMN IF NOT EXISTS diagnosis_json TEXT`;
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

export function isValidSlug(slug: string): boolean {
  if (!slug || typeof slug !== "string") return false;
  const trimmed = slug.trim();
  if (trimmed.length < 2 || trimmed.length > 63) return false;
  if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$/.test(trimmed)) return false;
  if (trimmed.includes("--")) return false;
  if (RESERVED_SLUGS.has(trimmed)) return false;
  return true;
}

export function slugify(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 63);
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export async function ensureWorkspaceUser(): Promise<WorkspaceUser> {
  const sql = getDb();
  const displayName = process.env.KERTEX_WORKSPACE_NAME?.trim() || "Kertex Workspace";
  const email = process.env.KERTEX_WORKSPACE_EMAIL?.trim() || null;

  const existing = (await sql`
    SELECT id, github_id, login, display_name, email, avatar_url, status
    FROM users
    WHERE login = ${DEFAULT_WORKSPACE_LOGIN}
    LIMIT 1
  `) as Record<string, unknown>[];

  if (existing.length > 0) {
    const u = existing[0];
    return {
      id: String(u.id),
      githubId: u.github_id != null ? Number(u.github_id) : null,
      login: String(u.login),
      displayName: String(u.display_name ?? u.login),
      email: u.email != null ? String(u.email) : null,
      avatarUrl: u.avatar_url != null ? String(u.avatar_url) : null,
      status: String(u.status ?? "ACTIVE"),
    };
  }

  // Upsert single workspace user row ONLY — never inserts demo projects or deployments.
  const inserted = (await sql`
    INSERT INTO users (id, login, display_name, email, status)
    VALUES (${DEFAULT_WORKSPACE_USER_ID}::uuid, ${DEFAULT_WORKSPACE_LOGIN}, ${displayName}, ${email}, 'ACTIVE')
    ON CONFLICT (login) DO UPDATE SET updated_at = CURRENT_TIMESTAMP
    RETURNING id, github_id, login, display_name, email, avatar_url, status
  `) as Record<string, unknown>[];

  const u = inserted[0];
  return {
    id: String(u.id),
    githubId: u.github_id != null ? Number(u.github_id) : null,
    login: String(u.login),
    displayName: String(u.display_name ?? u.login),
    email: u.email != null ? String(u.email) : null,
    avatarUrl: u.avatar_url != null ? String(u.avatar_url) : null,
    status: String(u.status ?? "ACTIVE"),
  };
}
