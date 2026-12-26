import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { ensureSchema, getDb } from "@/lib/db";
import {
  fetchGitHubRepo,
  fetchRepoTree,
  resolveSitePreview,
  splitRepoFullName,
} from "@/lib/worker-engine";
import { apiError, handleRouteError } from "../../../../_lib/helpers";

export const dynamic = "force-dynamic";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".cjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".wasm": "application/wasm",
  ".map": "application/json; charset=utf-8",
};

function getContentType(filePath: string): string {
  const ext = path.posix.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? "application/octet-stream";
}

function isSafeRelativePath(segments: string[]): string | null {
  if (segments.length === 0) return "index.html";

  const cleanParts: string[] = [];
  for (const rawSeg of segments) {
    if (!rawSeg) continue;
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSeg);
    } catch {
      return null;
    }
    if (
      decoded.includes("\0") ||
      decoded.includes("\\") ||
      decoded.includes("/") ||
      decoded === ".." ||
      decoded === "." ||
      decoded.toLowerCase().includes("%2e%2e")
    ) {
      return null;
    }
    cleanParts.push(decoded);
  }

  if (cleanParts.length === 0) return "index.html";
  const joined = path.posix.normalize(cleanParts.join("/"));
  if (joined.startsWith("/") || joined.startsWith("..") || joined.includes("/../")) {
    return null;
  }
  return joined;
}

function injectBaseHref(html: string, baseHref: string): string {
  if (/<base\s+[^>]*href=/i.test(html)) {
    return html;
  }
  const tag = `<base href="${baseHref}">`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}\n${tag}`);
  }
  return `${tag}\n${html}`;
}

async function fetchRawAsset(
  owner: string,
  repo: string,
  branch: string,
  repoRelPath: string,
): Promise<Response> {
  const encodedPath = repoRelPath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branch)}/${encodedPath}`;
  const headers: Record<string, string> = {
    "User-Agent": "Kertex-Static-Proxy/1.0",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    return await fetch(rawUrl, { headers, cache: "no-store", signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ slug: string; path?: string[] }> },
) {
  try {
    await ensureSchema();
    const { slug: rawSlug, path: pathSegments = [] } = await context.params;
    const slug = rawSlug.trim().toLowerCase();
    if (!slug) {
      return apiError("SITE_NOT_FOUND", "No deployment found for this slug.", 404);
    }

    const relPath = isSafeRelativePath(pathSegments);
    if (!relPath) {
      return apiError("INVALID_PATH", "Invalid asset path.", 400);
    }

    const sql = getDb();
    const rows = (await sql`
      SELECT p.slug, p.repo_full_name, p.default_branch, p.output_dir,
             ld.branch AS latest_branch
      FROM projects p
      LEFT JOIN LATERAL (
        SELECT branch FROM deployments d
        WHERE d.project_id = p.id
        ORDER BY d.seq DESC
        LIMIT 1
      ) ld ON TRUE
      WHERE LOWER(p.slug) = ${slug}
      LIMIT 1
    `) as {
      slug: string;
      repo_full_name: string;
      default_branch: string;
      output_dir: string;
      latest_branch: string | null;
    }[];

    if (rows.length === 0) {
      return apiError("SITE_NOT_FOUND", "No deployment found for this slug.", 404);
    }

    const project = rows[0];
    const parts = splitRepoFullName(project.repo_full_name);
    if (!parts) {
      return apiError("INVALID_REPO", "Project repository metadata is invalid.", 400);
    }

    const branch = project.latest_branch || project.default_branch || "main";
    const [repoRes, treeRes] = await Promise.all([
      fetchGitHubRepo(project.repo_full_name),
      fetchRepoTree(parts.owner, parts.repo, branch),
    ]);

    const treePaths = new Set<string>(
      treeRes.ok
        ? treeRes.tree
            .filter((e) => e.type === "blob" && e.mode !== "120000")
            .map((e) => e.path)
        : [],
    );

    const resolution = resolveSitePreview(
      repoRes.ok ? repoRes.data : null,
      treePaths,
      parts.owner,
      parts.repo,
      project.output_dir || "dist",
    );

    // Determine staticRoot even if homepage/has_pages is set when raw asset endpoint is hit directly.
    let staticRoot = resolution.staticRoot;
    if (staticRoot === null) {
      const candidates = [
        `${project.output_dir || "dist"}/index.html`,
        "dist/index.html",
        "build/index.html",
        "out/index.html",
        "index.html",
      ];
      const found = candidates.find((c) => treePaths.has(c));
      if (found) {
        staticRoot = found === "index.html" ? "" : found.slice(0, -"/index.html".length);
      }
    }

    if (staticRoot === null) {
      return apiError("NO_STATIC_ASSETS", "No static HTML entrypoint was found in this repository.", 404);
    }

    const targetRepoPath = staticRoot ? `${staticRoot}/${relPath}` : relPath;
    let upstream = await fetchRawAsset(parts.owner, parts.repo, branch, targetRepoPath);
    let servedPath = targetRepoPath;

    // SPA fallback: if a path has no file extension and isn't found, serve index.html
    if (!upstream.ok && upstream.status === 404 && !path.posix.extname(relPath)) {
      const indexRepoPath = staticRoot ? `${staticRoot}/index.html` : "index.html";
      upstream = await fetchRawAsset(parts.owner, parts.repo, branch, indexRepoPath);
      servedPath = indexRepoPath;
    }

    if (!upstream.ok) {
      return apiError("ASSET_NOT_FOUND", `Static asset '${relPath}' was not found.`, 404);
    }

    const contentType = getContentType(servedPath);
    const baseHeaders = new Headers({
      "Content-Type": contentType,
      "Content-Security-Policy":
        "sandbox allow-scripts allow-forms allow-popups; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https:; style-src 'unsafe-inline' https:; img-src data: https:; font-src data: https:; connect-src https:;",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
    });

    if (contentType.startsWith("text/html")) {
      const rawHtml = await upstream.text();
      const baseHref = `/api/sites/${encodeURIComponent(project.slug)}/raw/`;
      const htmlWithBase = injectBaseHref(rawHtml, baseHref);
      return new NextResponse(htmlWithBase, { status: 200, headers: baseHeaders });
    }

    const body = await upstream.arrayBuffer();
    return new NextResponse(body, { status: 200, headers: baseHeaders });
  } catch (err) {
    return handleRouteError(err, "Failed to serve static site asset");
  }
}
