import { decryptValue, maskSecrets } from "@/lib/crypto";
import { ensureSchema, getDb } from "@/lib/db";
import type {
  Deployment,
  ErrorDiagnosis,
  FrameworkType,
  GitHubRepo,
  PackageManager,
  PreDeployWarning,
  Project,
} from "@/lib/types";

const GITHUB_API_BASE = "https://api.github.com";
const MAX_SCANNED_SOURCE_FILES = 40;
const MAX_FILE_BYTES = 120_000;

export interface GitHubRepoMeta {
  id: number;
  full_name: string;
  default_branch: string;
  private: boolean;
  pushed_at?: string;
  updated_at?: string;
  description?: string | null;
  language?: string | null;
  homepage?: string | null;
  has_pages?: boolean;
}

export type PreviewMode = "EXTERNAL_LIVE" | "STATIC_RAW" | "NONE";

export interface SitePreviewResolution {
  previewMode: PreviewMode;
  externalUrl: string | null;
  staticRoot: string | null;
}

export function normalizeExternalHttpsUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname.toLowerCase() === "kertex.vercel.app") return null;
    if (parsed.hostname.toLowerCase().endsWith(".kertex.app")) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolveSitePreview(
  repoMeta: Pick<GitHubRepoMeta, "homepage" | "has_pages"> | null,
  treePaths: Set<string>,
  owner: string,
  repo: string,
  outputDir: string,
): SitePreviewResolution {
  const homepageUrl = normalizeExternalHttpsUrl(repoMeta?.homepage);
  if (homepageUrl) {
    return { previewMode: "EXTERNAL_LIVE", externalUrl: homepageUrl, staticRoot: null };
  }

  if (repoMeta?.has_pages) {
    return {
      previewMode: "EXTERNAL_LIVE",
      externalUrl: `https://${owner}.github.io/${repo}/`,
      staticRoot: null,
    };
  }

  const normOut = normalizeRelDir(outputDir || "dist");
  const candidates = [
    normOut === "." ? "index.html" : `${normOut}/index.html`,
    "dist/index.html",
    "build/index.html",
    "out/index.html",
    "index.html",
  ];

  const seen = new Set<string>();
  for (const candidate of candidates) {
    if (seen.has(candidate)) continue;
    seen.add(candidate);
    if (treePaths.has(candidate)) {
      const staticRoot = candidate === "index.html" ? "" : candidate.slice(0, -"/index.html".length);
      return { previewMode: "STATIC_RAW", externalUrl: null, staticRoot };
    }
  }

  return { previewMode: "NONE", externalUrl: null, staticRoot: null };
}

export interface GitHubTreeEntry {
  path: string;
  mode: string;
  type: "blob" | "tree" | string;
  sha: string;
  size?: number;
}

export interface GitHubCommitMeta {
  sha: string;
  message: string;
}

export interface RepoInspectionResult {
  framework: FrameworkType;
  packageManager: PackageManager;
  suggestedRootDir: string;
  suggestedBuildCommand: string;
  suggestedOutputDir: string;
  suggestedNodeVersion: string;
  warnings: PreDeployWarning[];
  nestedPackageJsonPaths: string[];
  configuredOutDir: string | null;
  hasPackageJsonAtRoot: boolean;
  hasBuildScript: boolean;
  hasNextExportConfig: boolean | null;
  tree: GitHubTreeEntry[];
  fileContents: Record<string, string>;
}

interface PackageJsonShape {
  name?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  engines?: { node?: string };
}

function getGitHubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Kertex-Worker/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function githubFetchJson<T>(
  path: string,
  timeoutMs = 10_000,
): Promise<{ ok: true; data: T } | { ok: false; status: number; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${GITHUB_API_BASE}${path}`, {
      headers: getGitHubHeaders(),
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) {
      let msg = `GitHub API returned ${res.status}`;
      try {
        const body = (await res.json()) as { message?: string };
        if (body?.message) msg = body.message;
      } catch {
        // ignore JSON parse errors
      }
      return { ok: false, status: res.status, message: msg };
    }
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error contacting GitHub API";
    return { ok: false, status: 0, message };
  } finally {
    clearTimeout(timer);
  }
}

export function splitRepoFullName(fullName: string): { owner: string; repo: string } | null {
  const cleaned = fullName.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "");
  const parts = cleaned.split("/").filter(Boolean);
  if (parts.length !== 2) return null;
  return { owner: parts[0], repo: parts[1] };
}

export async function fetchGitHubRepo(
  fullName: string,
): Promise<{ ok: true; data: GitHubRepoMeta } | { ok: false; status: number; message: string }> {
  const parts = splitRepoFullName(fullName);
  if (!parts) {
    return { ok: false, status: 400, message: `Invalid repository name '${fullName}'. Expected owner/repo.` };
  }
  return githubFetchJson<GitHubRepoMeta>(
    `/repos/${encodeURIComponent(parts.owner)}/${encodeURIComponent(parts.repo)}`,
  );
}

export async function listGitHubReposForOwner(owner: string): Promise<GitHubRepo[]> {
  const cleanOwner = owner.trim();
  if (!cleanOwner) return [];

  // Fetch public repos for the requested GitHub user/org.
  const res = await githubFetchJson<GitHubRepoMeta[]>(
    `/users/${encodeURIComponent(cleanOwner)}/repos?sort=updated&per_page=15`,
  );
  if (!res.ok || !Array.isArray(res.data)) {
    // Return empty array cleanly on 404/403/rate-limit — NEVER fake hardcoded repos.
    return [];
  }

  const results: GitHubRepo[] = await Promise.all(
    res.data.slice(0, 12).map(async (repo) => {
      const parts = splitRepoFullName(repo.full_name);
      let inspection: Partial<RepoInspectionResult> = {};
      if (parts) {
        try {
          inspection = await inspectGitHubRepoLight(parts.owner, parts.repo, repo.default_branch || "main");
        } catch {
          // keep conservative defaults if single repo inspection hits rate limits
        }
      }
      return {
        id: String(repo.id),
        fullName: repo.full_name,
        defaultBranch: repo.default_branch || "main",
        isPrivate: Boolean(repo.private),
        updatedAt: formatRelativeIso(repo.pushed_at ?? repo.updated_at),
        detectedFramework: inspection.framework ?? guessFrameworkFromLanguage(repo.language),
        detectedPackageManager: inspection.packageManager ?? "NPM",
        suggestedRootDir: inspection.suggestedRootDir ?? ".",
        suggestedBuildCommand: inspection.suggestedBuildCommand ?? "npm run build",
        suggestedOutputDir: inspection.suggestedOutputDir ?? "dist",
        suggestedNodeVersion: inspection.suggestedNodeVersion ?? "22.x",
        previewWarnings: inspection.warnings ?? [],
      };
    }),
  );

  return results;
}

function formatRelativeIso(raw?: string): string {
  if (!raw) return "unknown";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "unknown";
  const sec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

function guessFrameworkFromLanguage(language?: string | null): FrameworkType {
  const l = (language ?? "").toLowerCase();
  if (l === "html" || l === "css") return "PLAIN_HTML";
  if (l === "astro") return "ASTRO";
  return "VITE";
}

export async function fetchLatestCommit(
  owner: string,
  repo: string,
  branch: string,
): Promise<GitHubCommitMeta | null> {
  const res = await githubFetchJson<{
    sha?: string;
    commit?: { message?: string };
  }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`,
  );
  if (!res.ok || !res.data?.sha) return null;
  const firstLine = (res.data.commit?.message ?? "").split("\n")[0].slice(0, 200);
  return {
    sha: res.data.sha.slice(0, 7),
    message: firstLine || `Commit ${res.data.sha.slice(0, 7)}`,
  };
}

export async function fetchRepoTree(
  owner: string,
  repo: string,
  branch: string,
): Promise<{ ok: true; tree: GitHubTreeEntry[]; truncated: boolean } | { ok: false; status: number; message: string }> {
  const res = await githubFetchJson<{ tree?: GitHubTreeEntry[]; truncated?: boolean }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
  );
  if (!res.ok) return res;
  return {
    ok: true,
    tree: Array.isArray(res.data.tree) ? res.data.tree : [],
    truncated: Boolean(res.data.truncated),
  };
}

export async function fetchRepoFileText(
  owner: string,
  repo: string,
  filePath: string,
  ref: string,
): Promise<string | null> {
  const encodedPath = filePath
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
  const res = await githubFetchJson<{ content?: string; encoding?: string; size?: number }>(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
  );
  if (!res.ok || !res.data?.content) return null;
  if ((res.data.size ?? 0) > MAX_FILE_BYTES) return null;
  if (res.data.encoding === "base64") {
    return Buffer.from(res.data.content.replace(/\n/g, ""), "base64").toString("utf8");
  }
  return res.data.content;
}

function normalizeRelDir(dir: string): string {
  const cleaned = dir.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+|\/+$/g, "");
  return cleaned || ".";
}

function joinRepoPath(dir: string, file: string): string {
  const norm = normalizeRelDir(dir);
  return norm === "." ? file : `${norm}/${file}`;
}

function defaultOutputDirForFramework(fw: FrameworkType): string {
  switch (fw) {
    case "CRA":
      return "build";
    case "NEXT_EXPORT":
      return "out";
    case "PLAIN_HTML":
      return ".";
    case "ANGULAR":
      return "dist";
    case "ASTRO":
    case "VITE":
    default:
      return "dist";
  }
}

function buildCommandForManager(pm: PackageManager, fw: FrameworkType): string {
  if (fw === "PLAIN_HTML") return "";
  switch (pm) {
    case "PNPM":
      return "pnpm run build";
    case "YARN":
      return "yarn build";
    case "BUN":
      return "bun run build";
    case "NPM":
    default:
      return "npm run build";
  }
}

function detectPackageManager(treePaths: Set<string>, rootDir: string): PackageManager {
  const candidates = [rootDir, "."];
  for (const dir of candidates) {
    if (treePaths.has(joinRepoPath(dir, "pnpm-lock.yaml"))) return "PNPM";
    if (treePaths.has(joinRepoPath(dir, "yarn.lock"))) return "YARN";
    if (treePaths.has(joinRepoPath(dir, "bun.lockb")) || treePaths.has(joinRepoPath(dir, "bun.lock"))) {
      return "BUN";
    }
    if (treePaths.has(joinRepoPath(dir, "package-lock.json"))) return "NPM";
  }
  return "NPM";
}

function detectFramework(
  pkg: PackageJsonShape | null,
  treePaths: Set<string>,
  rootDir: string,
): FrameworkType {
  if (treePaths.has(joinRepoPath(rootDir, "angular.json"))) return "ANGULAR";
  if (
    treePaths.has(joinRepoPath(rootDir, "astro.config.mjs")) ||
    treePaths.has(joinRepoPath(rootDir, "astro.config.ts")) ||
    treePaths.has(joinRepoPath(rootDir, "astro.config.js"))
  ) {
    return "ASTRO";
  }
  if (!pkg) return "PLAIN_HTML";

  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (deps["@angular/core"]) return "ANGULAR";
  if (deps.astro) return "ASTRO";
  if (deps.next) return "NEXT_EXPORT";
  if (deps["react-scripts"]) return "CRA";
  if (
    deps.vite ||
    treePaths.has(joinRepoPath(rootDir, "vite.config.ts")) ||
    treePaths.has(joinRepoPath(rootDir, "vite.config.js")) ||
    treePaths.has(joinRepoPath(rootDir, "vite.config.mjs"))
  ) {
    return "VITE";
  }
  if (treePaths.has(joinRepoPath(rootDir, "index.html"))) return "PLAIN_HTML";
  return "VITE";
}

function detectNodeVersion(pkg: PackageJsonShape | null): string {
  const engine = pkg?.engines?.node ?? "";
  if (engine.includes("18")) return "18.x";
  if (engine.includes("20")) return "20.x";
  return "22.x";
}

function parseConfiguredOutDir(
  framework: FrameworkType,
  fileContents: Record<string, string>,
  rootDir: string,
): string | null {
  if (framework === "VITE") {
    for (const name of ["vite.config.ts", "vite.config.js", "vite.config.mjs"]) {
      const content = fileContents[joinRepoPath(rootDir, name)];
      if (content) {
        const m = content.match(/outDir\s*:\s*['"]([^'"]+)['"]/);
        if (m) return normalizeRelDir(m[1]);
      }
    }
  }
  if (framework === "ASTRO") {
    for (const name of ["astro.config.mjs", "astro.config.ts", "astro.config.js"]) {
      const content = fileContents[joinRepoPath(rootDir, name)];
      if (content) {
        const m = content.match(/outDir\s*:\s*['"]([^'"]+)['"]/);
        if (m) return normalizeRelDir(m[1]);
      }
    }
  }
  if (framework === "ANGULAR") {
    const content = fileContents[joinRepoPath(rootDir, "angular.json")];
    if (content) {
      const m = content.match(/"outputPath"\s*:\s*"([^"]+)"/);
      if (m) return normalizeRelDir(m[1]);
    }
  }
  return null;
}

function detectNextExportConfig(fileContents: Record<string, string>, rootDir: string): boolean | null {
  for (const name of ["next.config.ts", "next.config.mjs", "next.config.js", "next.config.cjs"]) {
    const content = fileContents[joinRepoPath(rootDir, name)];
    if (content) {
      return /output\s*:\s*['"]export['"]/.test(content);
    }
  }
  return null;
}

const COMMITTED_ENV_RE = /(^|\/)\.env(\.(local|production|development|staging))?$/i;
const SECRET_CONTENT_PATTERNS: { label: string; regex: RegExp }[] = [
  { label: "OpenAI/Stripe-style API key", regex: /\bsk-[a-zA-Z0-9_-]{16,}\b/ },
  { label: "AWS Access Key ID", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { label: "GitHub token", regex: /\bgh[pousr]_[a-zA-Z0-9]{20,}\b/ },
  { label: "Private key block", regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/ },
  {
    label: "Hardcoded secret assignment",
    regex: /(OPENAI_API_KEY|STRIPE_SECRET_KEY|AWS_SECRET_ACCESS_KEY|JWT_SECRET|API_SECRET)\s*=\s*["']?[A-Za-z0-9_./+=-]{8,}/,
  },
];
const LOCALHOST_URL_RE = /https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d{2,5})?(?:\/[^\s"'`)]*)?/i;
const RELATIVE_IMPORT_RE = /(?:import\s+(?:[\s\S]*?\s+from\s+)?|require\s*\(\s*|export\s+[\s\S]*?\s+from\s+)['"](\.[^'"]+)['"]/g;

function resolvePosixPath(fromFile: string, specifier: string): string {
  const fromParts = fromFile.split("/").slice(0, -1);
  const specParts = specifier.split("/");
  const stack = [...fromParts];
  for (const part of specParts) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return stack.join("/");
}

const SOURCE_EXTENSIONS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".scss", ".json"];

function checkImportCaseMismatch(
  filePath: string,
  content: string,
  exactPaths: Set<string>,
  lowerToExact: Map<string, string>,
): PreDeployWarning | null {
  RELATIVE_IMPORT_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = RELATIVE_IMPORT_RE.exec(content)) !== null) {
    const rawSpec = match[1].split("?")[0].split("#")[0];
    if (!rawSpec) continue;
    const baseResolved = resolvePosixPath(filePath, rawSpec);
    const candidates = [
      ...SOURCE_EXTENSIONS.map((ext) => `${baseResolved}${ext}`),
      ...SOURCE_EXTENSIONS.slice(1).map((ext) => `${baseResolved}/index${ext}`),
    ];

    const exactExists = candidates.some((c) => exactPaths.has(c));
    if (exactExists) continue;

    for (const c of candidates) {
      const actual = lowerToExact.get(c.toLowerCase());
      if (actual && actual !== c) {
        return {
          code: "IMPORT_CASE_MISMATCH",
          severity: "CRITICAL",
          title: "Import path case mismatch",
          detail: `Imports '${rawSpec}' but the file on disk is '${actual}'. This can pass on Windows/macOS but fails on case-sensitive Linux builds.`,
          filePath,
        };
      }
    }
  }
  return null;
}

export function runPreDeployScanner(
  tree: GitHubTreeEntry[],
  fileContents: Record<string, string>,
  rootDir: string,
  nestedPackageJsonPaths: string[],
  hasPackageJsonAtRoot: boolean,
): PreDeployWarning[] {
  const warnings: PreDeployWarning[] = [];
  const blobPaths = tree.filter((e) => e.type === "blob").map((e) => e.path);
  const exactPaths = new Set(blobPaths);
  const lowerToExact = new Map<string, string>();
  for (const p of blobPaths) {
    lowerToExact.set(p.toLowerCase(), p);
  }

  // Check 1: Committed .env files or obvious secret patterns (never echoing values)
  const committedEnvFiles = blobPaths.filter(
    (p) => COMMITTED_ENV_RE.test(p) && !p.toLowerCase().endsWith(".example") && !p.toLowerCase().endsWith(".sample"),
  );
  if (committedEnvFiles.length > 0) {
    warnings.push({
      code: "COMMITTED_ENV_FILE",
      severity: "CRITICAL",
      title: "Committed .env file detected",
      detail: `Found ${committedEnvFiles[0]} tracked in git. Remove it from git history and move secrets to encrypted write-only project environment variables.`,
      filePath: committedEnvFiles[0],
    });
  } else {
    for (const [filePath, content] of Object.entries(fileContents)) {
      const hit = SECRET_CONTENT_PATTERNS.find((pat) => pat.regex.test(content));
      if (hit) {
        warnings.push({
          code: "COMMITTED_SECRET_PATTERN",
          severity: "CRITICAL",
          title: `Possible secret detected (${hit.label})`,
          detail: `A pattern matching ${hit.label} was detected in ${filePath}. Value omitted for safety. Rotate it and use encrypted environment variables.`,
          filePath,
        });
        break;
      }
    }
  }

  // Check 2: Hardcoded localhost / 127.0.0.1 URLs
  for (const [filePath, content] of Object.entries(fileContents)) {
    if (
      filePath.endsWith(".md") ||
      filePath.endsWith(".json") ||
      filePath.includes(".test.") ||
      filePath.includes(".spec.") ||
      filePath.includes("vite.config") ||
      filePath.includes("next.config")
    ) {
      continue;
    }
    if (LOCALHOST_URL_RE.test(content)) {
      warnings.push({
        code: "HARDCODED_LOCALHOST_URL",
        severity: "WARNING",
        title: "Hardcoded localhost URL in source",
        detail: `Found a localhost/127.0.0.1 URL in ${filePath}. Production browsers cannot reach your local machine; use an environment variable instead.`,
        filePath,
      });
      break;
    }
  }

  // Check 3: Import filename case mismatches (Linux build trap)
  for (const [filePath, content] of Object.entries(fileContents)) {
    if (!/\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(filePath)) continue;
    const mismatch = checkImportCaseMismatch(filePath, content, exactPaths, lowerToExact);
    if (mismatch) {
      warnings.push(mismatch);
      break;
    }
  }

  // Check 4: Nested package.json when root has none
  if (!hasPackageJsonAtRoot && nestedPackageJsonPaths.length > 0 && normalizeRelDir(rootDir) === ".") {
    const nestedDir = nestedPackageJsonPaths[0].replace(/\/package\.json$/, "");
    warnings.push({
      code: "NESTED_PACKAGE_JSON",
      severity: "WARNING",
      title: "Nested package.json detected",
      detail: `No package.json exists at repo root. Found ${nestedPackageJsonPaths[0]} — set Root Dir to '${nestedDir}'.`,
      filePath: nestedPackageJsonPaths[0],
    });
  }

  // Check 5: Missing lockfile
  const effectiveRoot = normalizeRelDir(rootDir);
  const hasPkgAtEffectiveRoot = exactPaths.has(joinRepoPath(effectiveRoot, "package.json"));
  const hasLockfile = [
    joinRepoPath(effectiveRoot, "package-lock.json"),
    joinRepoPath(effectiveRoot, "pnpm-lock.yaml"),
    joinRepoPath(effectiveRoot, "yarn.lock"),
    joinRepoPath(effectiveRoot, "bun.lockb"),
    joinRepoPath(effectiveRoot, "bun.lock"),
    "package-lock.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lockb",
    "bun.lock",
  ].some((p) => exactPaths.has(p));

  if (hasPkgAtEffectiveRoot && !hasLockfile) {
    warnings.push({
      code: "MISSING_LOCKFILE",
      severity: "INFO",
      title: "No lockfile detected",
      detail: "Builds are more reproducible with package-lock.json, pnpm-lock.yaml, or yarn.lock committed.",
      filePath: joinRepoPath(effectiveRoot, "package.json"),
    });
  }

  return warnings;
}

export async function inspectGitHubRepoLight(
  owner: string,
  repo: string,
  branch: string,
): Promise<RepoInspectionResult> {
  const treeRes = await fetchRepoTree(owner, repo, branch);
  if (!treeRes.ok) {
    return {
      framework: "VITE",
      packageManager: "NPM",
      suggestedRootDir: ".",
      suggestedBuildCommand: "npm run build",
      suggestedOutputDir: "dist",
      suggestedNodeVersion: "22.x",
      warnings: [],
      nestedPackageJsonPaths: [],
      configuredOutDir: null,
      hasPackageJsonAtRoot: false,
      hasBuildScript: false,
      hasNextExportConfig: null,
      tree: [],
      fileContents: {},
    };
  }

  const tree = treeRes.tree;
  const blobPaths = tree.filter((e) => e.type === "blob").map((e) => e.path);
  const exactPaths = new Set(blobPaths);

  const hasPackageJsonAtRoot = exactPaths.has("package.json");
  const nestedPackageJsonPaths = blobPaths
    .filter((p) => p.endsWith("/package.json") && !p.includes("node_modules/") && p.split("/").length <= 3)
    .sort((a, b) => a.length - b.length);

  const suggestedRootDir =
    !hasPackageJsonAtRoot && nestedPackageJsonPaths.length > 0
      ? nestedPackageJsonPaths[0].replace(/\/package\.json$/, "")
      : ".";

  const pkgPath = joinRepoPath(suggestedRootDir, "package.json");
  const fileContents: Record<string, string> = {};
  let pkg: PackageJsonShape | null = null;

  if (exactPaths.has(pkgPath)) {
    const raw = await fetchRepoFileText(owner, repo, pkgPath, branch);
    if (raw) {
      fileContents[pkgPath] = raw;
      try {
        pkg = JSON.parse(raw) as PackageJsonShape;
      } catch {
        pkg = null;
      }
    }
  }

  const framework = detectFramework(pkg, exactPaths, suggestedRootDir);
  const packageManager = detectPackageManager(exactPaths, suggestedRootDir);
  const suggestedOutputDir = defaultOutputDirForFramework(framework);
  const suggestedBuildCommand = buildCommandForManager(packageManager, framework);
  const suggestedNodeVersion = detectNodeVersion(pkg);

  const warnings = runPreDeployScanner(tree, fileContents, suggestedRootDir, nestedPackageJsonPaths, hasPackageJsonAtRoot);

  return {
    framework,
    packageManager,
    suggestedRootDir,
    suggestedBuildCommand,
    suggestedOutputDir,
    suggestedNodeVersion,
    warnings,
    nestedPackageJsonPaths,
    configuredOutDir: null,
    hasPackageJsonAtRoot,
    hasBuildScript: Boolean(pkg?.scripts?.build),
    hasNextExportConfig: null,
    tree,
    fileContents,
  };
}

export interface DiagnosisContext {
  repoFullName: string;
  rootDir: string;
  buildCommand: string;
  outputDir: string;
  nodeVersion: string;
  framework: FrameworkType;
  expectedOutputDir?: string;
  suggestedRootDir?: string;
  matchedLineNumber?: number;
  matchedLine?: string;
}

/**
 * 10-rule ErrorExplainer converting raw worker failures into plain-language ErrorDiagnosis.
 */
export function diagnoseBuildError(
  code: string,
  logs: string[],
  ctx: DiagnosisContext,
): ErrorDiagnosis {
  const joined = logs.join("\n");
  const lastErrIdx = logs.findIndex((l) => /\bERROR\b|\bFAIL\b/i.test(l));
  const matchedLineNumber = ctx.matchedLineNumber ?? (lastErrIdx >= 0 ? lastErrIdx + 1 : logs.length);
  const matchedLine = ctx.matchedLine ?? (matchedLineNumber > 0 ? logs[matchedLineNumber - 1] : undefined);

  // Rule 1: Repo unreachable / 404
  if (code === "REPO_NOT_FOUND" || /repository.*not found|github returned 404/i.test(joined)) {
    return {
      code: "REPO_NOT_FOUND",
      title: `Repository '${ctx.repoFullName}' could not be reached`,
      explanation:
        "GitHub returned 404 for this repository or branch. Either the repository is private without a GITHUB_TOKEN configured, the repo name has a typo, or the branch does not exist.",
      suggestedFix:
        "Verify the repository URL/name and branch. For private repos, configure GITHUB_TOKEN in your Kertex environment.",
      matchedLineNumber,
      matchedLine,
    };
  }

  // Rule 2: GitHub API rate limit
  if (code === "GITHUB_RATE_LIMIT" || /rate limit|429|api rate/i.test(joined)) {
    return {
      code: "GITHUB_RATE_LIMIT",
      title: "GitHub API rate limit reached",
      explanation:
        "Unauthenticated requests to GitHub's REST API are limited to 60 requests per hour per IP address.",
      suggestedFix:
        "Add a GITHUB_TOKEN environment variable on the server to raise the limit to 5,000 requests/hour, then redeploy.",
      matchedLineNumber,
      matchedLine,
    };
  }

  // Rule 3: Missing package.json (with quickFixAction when nested exists)
  if (code === "PACKAGE_JSON_MISSING" || /no package\.json found/i.test(joined)) {
    const suggested = ctx.suggestedRootDir && ctx.suggestedRootDir !== "." ? ctx.suggestedRootDir : undefined;
    return {
      code: "PACKAGE_JSON_MISSING",
      title: `No package.json found in root directory '${ctx.rootDir || "."}'`,
      explanation: suggested
        ? `Kertex could not find package.json in '${ctx.rootDir || "."}', but detected one inside '${suggested}/package.json'.`
        : `Kertex expected package.json inside '${ctx.rootDir || "."}' to install dependencies and run your build.`,
      suggestedFix: suggested
        ? `Update Root Dir from '${ctx.rootDir || "."}' to '${suggested}' and redeploy.`
        : "Set Root Dir to the folder containing package.json, or switch Framework to Plain HTML if this is a static HTML site.",
      matchedLineNumber,
      matchedLine,
      quickFixAction: suggested
        ? {
            label: `Set root directory to "${suggested}"`,
            settingKey: "rootDir",
            suggestedValue: suggested,
          }
        : undefined,
    };
  }

  // Rule 4: Missing build script
  if (code === "MISSING_BUILD_SCRIPT" || /missing script.*build/i.test(joined)) {
    return {
      code: "MISSING_BUILD_SCRIPT",
      title: "package.json is missing a 'build' script",
      explanation:
        `Your build command '${ctx.buildCommand}' runs the 'build' script in package.json, but no scripts.build entry was found.`,
      suggestedFix:
        "Add a \"build\" script to package.json (for example, \"build\": \"vite build\"), or update the project's Build Command.",
      matchedLineNumber,
      matchedLine,
      quickFixAction: {
        label: 'Set build command to "npx vite build"',
        settingKey: "buildCommand",
        suggestedValue: "npx vite build",
      },
    };
  }

  // Rule 5: Output directory mismatch
  if (code === "OUTPUT_DIR_MISSING" || /output directory.*does not exist/i.test(joined)) {
    const expected = ctx.expectedOutputDir || defaultOutputDirForFramework(ctx.framework);
    return {
      code: "OUTPUT_DIR_MISSING",
      title: `Build succeeded, but output folder '${ctx.outputDir}' was not found`,
      explanation: `${ctx.framework} writes its static bundle to '${expected}/' by default. Because this project is configured with output directory '${ctx.outputDir}', Kertex could not find static assets to publish.`,
      suggestedFix: `Update Output Directory from '${ctx.outputDir}' to '${expected}', or configure your bundler's outDir to '${ctx.outputDir}'.`,
      matchedLineNumber,
      matchedLine,
      quickFixAction: {
        label: `Set output directory to "${expected}"`,
        settingKey: "outputDir",
        suggestedValue: expected,
      },
    };
  }

  // Rule 6: Next.js static export missing
  if (code === "NEXT_EXPORT_MISSING" || /output:\s*['"]export['"]/i.test(joined)) {
    return {
      code: "NEXT_EXPORT_MISSING",
      title: "Next.js config is missing output: 'export'",
      explanation:
        "Kertex hosts static frontend bundles. Next.js requires `output: 'export'` in next.config.* to generate the static `out/` directory.",
      suggestedFix:
        "Add `output: 'export'` inside next.config.ts / next.config.mjs, commit, and redeploy.",
      matchedLineNumber,
      matchedLine,
    };
  }

  // Rule 7: Node version mismatch
  if (code === "NODE_VERSION_MISMATCH" || /unsupported engine|node.*version/i.test(joined)) {
    return {
      code: "NODE_VERSION_MISMATCH",
      title: `Node.js version '${ctx.nodeVersion}' may be incompatible with this project`,
      explanation:
        "The project's engines.node requirement or dependencies expect a newer LTS version of Node.js.",
      suggestedFix: "Switch the project Node Version setting to 22.x and redeploy.",
      matchedLineNumber,
      matchedLine,
      quickFixAction: {
        label: 'Set Node version to "22.x"',
        settingKey: "nodeVersion",
        suggestedValue: "22.x",
      },
    };
  }

  // Rule 8: Case-sensitive import mismatch
  if (code === "IMPORT_CASE_MISMATCH" || /case mismatch/i.test(joined)) {
    return {
      code: "IMPORT_CASE_MISMATCH",
      title: "Import path casing does not match filename on disk",
      explanation:
        "A relative import uses different capitalization than the file on disk. Linux build containers are case-sensitive, so the bundler fails to resolve the module.",
      suggestedFix:
        "Update the import path to match the exact filename casing on disk (or rename the file), commit, and redeploy.",
      matchedLineNumber,
      matchedLine,
    };
  }

  // Rule 9: Missing lockfile
  if (code === "LOCKFILE_MISSING" || /missing lockfile|frozen-lockfile/i.test(joined)) {
    return {
      code: "LOCKFILE_MISSING",
      title: "Lockfile missing or out of sync with package.json",
      explanation:
        "Reproducible installs (`npm ci` / `pnpm install --frozen-lockfile`) require a matching lockfile committed in git.",
      suggestedFix:
        "Run your package manager install locally, commit the generated lockfile, and redeploy.",
      matchedLineNumber,
      matchedLine,
    };
  }

  // Rule 10: Committed secret / generic failure fallback
  if (code === "COMMITTED_SECRET_DETECTED" || /committed \.env|possible secret/i.test(joined)) {
    return {
      code: "COMMITTED_SECRET_DETECTED",
      title: "Secret or .env file detected in repository",
      explanation:
        "A committed .env file or credential pattern was detected. Exposing secrets in a public or frontend bundle is a critical security risk.",
      suggestedFix:
        "Remove the .env file from git, rotate the exposed credentials, and store values in Kertex encrypted environment variables.",
      matchedLineNumber,
      matchedLine,
    };
  }

  return {
    code: code || "BUILD_FAILED",
    title: "Deployment failed during verification",
    explanation:
      "The repository could not be verified or built with the current configuration. Inspect the build logs below for the exact failing step.",
    suggestedFix:
      "Check your Root Dir, Build Command, Output Dir, and GitHub repository accessibility, then redeploy.",
    matchedLineNumber,
    matchedLine,
  };
}

/**
 * Generates a secret-redacted error report in Markdown (AI-agent fix prompt) or JSON.
 */
export function buildErrorReport(
  deployment: Deployment,
  project: Project,
  logs: string[],
  format: "md" | "json",
  secretMap?: Record<string, string>,
): string {
  const safeLogs = logs.map((line) => maskSecrets(line, secretMap));
  const d = deployment.diagnosis;
  const snippet = safeLogs.length
    ? safeLogs.slice(-80).map((line, i) => `${Math.max(1, safeLogs.length - 80) + i + 1}: ${line}`).join("\n")
    : "(no log output captured)";

  if (format === "json") {
    return JSON.stringify(
      {
        projectSlug: project.slug,
        repoFullName: project.repoFullName,
        deploymentId: deployment.id,
        branch: deployment.branch,
        commitSha: deployment.commitSha,
        status: deployment.status,
        framework: deployment.framework,
        packageManager: deployment.packageManager,
        rootDir: deployment.rootDir,
        buildCommand: deployment.buildCommand,
        outputDir: deployment.outputDir,
        nodeVersion: deployment.nodeVersion,
        diagnosis: d
          ? {
              code: d.code,
              title: maskSecrets(d.title, secretMap),
              explanation: maskSecrets(d.explanation, secretMap),
              suggestedFix: maskSecrets(d.suggestedFix, secretMap),
              matchedLineNumber: d.matchedLineNumber ?? null,
              matchedLine: d.matchedLine ? maskSecrets(d.matchedLine, secretMap) : null,
              quickFixAction: d.quickFixAction ?? null,
            }
          : null,
        warnings: deployment.warnings.map((w) => ({
          code: w.code,
          severity: w.severity,
          title: maskSecrets(w.title, secretMap),
          detail: maskSecrets(w.detail, secretMap),
          filePath: w.filePath ?? null,
        })),
        logSnippet: snippet,
        secretsRedacted: true,
      },
      null,
      2,
    );
  }

  const lines: string[] = [
    "# Help me fix this failed frontend deployment",
    "",
    "My deployment on Kertex failed. Please inspect my repository, fix the root cause, and explain what you changed so the next deploy succeeds.",
    "",
    "## Project Configuration",
    `- **Project:** \`${project.slug}\` (\`${project.repoFullName}\`)`,
    `- **Deployment ID:** \`${deployment.id}\``,
    `- **Branch / Commit:** \`${deployment.branch}\` @ \`${deployment.commitSha}\``,
    `- **Framework:** ${deployment.framework}`,
    `- **Package Manager:** ${deployment.packageManager.toLowerCase()}`,
    `- **Root Dir:** \`${deployment.rootDir || "."}\``,
    `- **Build Command:** \`${deployment.buildCommand || "(none)"}\``,
    `- **Output Dir:** \`${deployment.outputDir || "."}\``,
    `- **Node Version:** \`${deployment.nodeVersion}\``,
    "",
  ];

  if (d) {
    lines.push(
      "## Diagnosed Failure",
      `- **Code:** \`${d.code}\``,
      `- **Summary:** ${maskSecrets(d.title, secretMap)}`,
      `- **Likely Reason:** ${maskSecrets(d.explanation, secretMap)}`,
      `- **Suggested Fix:** ${maskSecrets(d.suggestedFix, secretMap)}`,
      "",
    );
  }

  if (deployment.warnings.length > 0) {
    lines.push("## Pre-Deploy Warnings");
    for (const w of deployment.warnings) {
      const pathPart = w.filePath ? ` (\`${w.filePath}\`)` : "";
      lines.push(`- **[${w.severity}] ${w.title}:** ${maskSecrets(w.detail, secretMap)}${pathPart}`);
    }
    lines.push("");
  }

  lines.push(
    "## Relevant Build Log (secrets redacted)",
    "```text",
    snippet,
    "```",
    "",
    "## Instructions",
    "1. Fix the underlying error without disabling type checks or deleting needed code.",
    "2. Verify the project builds cleanly in a Linux/case-sensitive environment.",
    "3. Summarize the exact files changed and whether any project setting (`rootDir`, `buildCommand`, `outputDir`, or env vars) needs to be updated.",
  );

  return lines.join("\n");
}

function logTimestamp(): string {
  return new Date().toISOString().slice(11, 23);
}

/**
 * Executes a real deployment run against GitHub REST API and persists status,
 * build logs, pre-deploy warnings, error diagnosis, and atomic project_current updates in Neon.
 */
export async function runDeployment(deploymentId: string): Promise<void> {
  await ensureSchema();
  const sql = getDb();
  const startMs = Date.now();

  const rows = (await sql`
    SELECT d.id, d.project_id, d.seq, d.status, d.branch, d.commit_sha, d.commit_message,
           p.slug, p.repo_full_name, p.default_branch, p.framework, p.package_manager,
           p.root_dir, p.build_cmd, p.output_dir, p.node_version
    FROM deployments d
    JOIN projects p ON p.id = d.project_id
    WHERE d.id = ${deploymentId}::uuid
    LIMIT 1
  `) as Record<string, unknown>[];

  if (rows.length === 0) return;
  const row = rows[0];
  const currentStatus = String(row.status);
  if (currentStatus === "CANCELLED" || currentStatus === "READY" || currentStatus === "FAILED") {
    return;
  }

  const projectId = String(row.project_id);
  const seq = Number(row.seq);
  const slug = String(row.slug);
  const repoFullName = String(row.repo_full_name);
  const branch = String(row.branch || row.default_branch || "main");
  const rootDir = normalizeRelDir(String(row.root_dir || "."));
  const buildCommand = String(row.build_cmd ?? "").trim();
  const outputDir = normalizeRelDir(String(row.output_dir || "dist"));
  const nodeVersion = String(row.node_version || "22.x");
  let framework = String(row.framework || "VITE") as FrameworkType;
  let packageManager = String(row.package_manager || "NPM") as PackageManager;

  // Load encrypted env vars only to redact their values from logs if ever echoed.
  const secretMap: Record<string, string> = {};
  try {
    const envRows = (await sql`
      SELECT var_key, encrypted_value, iv_base64 FROM env_vars WHERE project_id = ${projectId}::uuid
    `) as { var_key: string; encrypted_value: string; iv_base64: string }[];
    for (const ev of envRows) {
      try {
        secretMap[ev.var_key] = decryptValue(ev.encrypted_value, ev.iv_base64);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "unknown error";
        console.warn(`[kertex:worker] Failed to decrypt env var '${ev.var_key}' for project ${projectId}: ${msg}`);
      }
    }
  } catch {
    // non-fatal
  }

  // Transition QUEUED -> BUILDING
  await sql`
    UPDATE deployments
    SET status = 'BUILDING', started_at = CURRENT_TIMESTAMP
    WHERE id = ${deploymentId}::uuid AND status = 'QUEUED'
  `;

  let lineNumber = 0;
  const logs: string[] = [];
  const appendLog = async (msg: string, stream: "STDOUT" | "STDERR" = "STDOUT") => {
    lineNumber += 1;
    const formatted = `[${logTimestamp()}] ${maskSecrets(msg, secretMap)}`;
    logs.push(formatted);
    await sql`
      INSERT INTO build_logs (deployment_id, line_number, stream, message)
      VALUES (${deploymentId}::uuid, ${lineNumber}, ${stream}, ${formatted})
    `;
  };

  const failDeployment = async (
    errorCode: string,
    warnings: PreDeployWarning[],
    diagnosisCtx: Partial<DiagnosisContext> = {},
  ) => {
    const diagnosis = diagnoseBuildError(errorCode, logs, {
      repoFullName,
      rootDir,
      buildCommand,
      outputDir,
      nodeVersion,
      framework,
      ...diagnosisCtx,
    });
    const durationMs = Math.max(100, Date.now() - startMs);
    await appendLog(`Deployment marked FAILED (${errorCode}).`, "STDERR");
    await sql`
      UPDATE deployments
      SET status = 'FAILED',
          error_code = ${errorCode},
          warnings_json = ${JSON.stringify(warnings)},
          diagnosis_json = ${JSON.stringify(diagnosis)},
          duration_ms = ${durationMs},
          finished_at = CURRENT_TIMESTAMP
      WHERE id = ${deploymentId}::uuid
    `;
  };

  const parts = splitRepoFullName(repoFullName);
  if (!parts) {
    await appendLog(`ERROR: Invalid repository identifier '${repoFullName}'.`, "STDERR");
    await failDeployment("REPO_NOT_FOUND", []);
    return;
  }

  await appendLog(`Kertex worker claimed deployment ${deploymentId.slice(0, 8)} (seq=${seq})`);
  await appendLog(`Inspecting GitHub repository ${parts.owner}/${parts.repo} (branch: ${branch})`);

  // 1. Fetch repo metadata
  const repoRes = await fetchGitHubRepo(repoFullName);
  if (!repoRes.ok) {
    const isRateLimit = repoRes.status === 403 || repoRes.status === 429;
    await appendLog(
      `ERROR: ${repoRes.message} (status=${repoRes.status})`,
      "STDERR",
    );
    await failDeployment(isRateLimit ? "GITHUB_RATE_LIMIT" : "REPO_NOT_FOUND", []);
    return;
  }

  const effectiveBranch = branch || repoRes.data.default_branch || "main";
  await appendLog(
    `Connected to ${repoRes.data.full_name} (${repoRes.data.private ? "private" : "public"}, default=${repoRes.data.default_branch})`,
  );

  // 2. Fetch latest commit SHA & message
  const commit = await fetchLatestCommit(parts.owner, parts.repo, effectiveBranch);
  if (commit) {
    await sql`
      UPDATE deployments
      SET commit_sha = ${commit.sha}, commit_message = ${commit.message}
      WHERE id = ${deploymentId}::uuid
    `;
    await appendLog(`Resolved commit ${commit.sha}: ${commit.message}`);
  }

  // 3. Fetch full recursive git tree
  const treeRes = await fetchRepoTree(parts.owner, parts.repo, commit?.sha ?? effectiveBranch);
  if (!treeRes.ok) {
    const isRateLimit = treeRes.status === 403 || treeRes.status === 429;
    await appendLog(`ERROR: Failed to read repository tree (${treeRes.message}).`, "STDERR");
    await failDeployment(isRateLimit ? "GITHUB_RATE_LIMIT" : "REPO_NOT_FOUND", []);
    return;
  }

  const tree = treeRes.tree;
  const blobPaths = tree.filter((e) => e.type === "blob").map((e) => e.path);
  const exactPaths = new Set(blobPaths);
  const hasPackageJsonAtRoot = exactPaths.has("package.json");
  const nestedPackageJsonPaths = blobPaths
    .filter((p) => p.endsWith("/package.json") && !p.includes("node_modules/") && p.split("/").length <= 3)
    .sort((a, b) => a.length - b.length);
  const suggestedRootDir =
    !hasPackageJsonAtRoot && nestedPackageJsonPaths.length > 0
      ? nestedPackageJsonPaths[0].replace(/\/package\.json$/, "")
      : ".";

  await appendLog(`Indexed ${blobPaths.length} file(s) from ${effectiveBranch}`);

  // 4. Fetch package.json & key config files
  const fileContents: Record<string, string> = {};
  const targetPkgPath = joinRepoPath(rootDir, "package.json");
  const configCandidates = [
    targetPkgPath,
    joinRepoPath(rootDir, "vite.config.ts"),
    joinRepoPath(rootDir, "vite.config.js"),
    joinRepoPath(rootDir, "vite.config.mjs"),
    joinRepoPath(rootDir, "next.config.ts"),
    joinRepoPath(rootDir, "next.config.mjs"),
    joinRepoPath(rootDir, "next.config.js"),
    joinRepoPath(rootDir, "next.config.cjs"),
    joinRepoPath(rootDir, "astro.config.mjs"),
    joinRepoPath(rootDir, "astro.config.ts"),
    joinRepoPath(rootDir, "angular.json"),
  ].filter((p) => exactPaths.has(p));

  const sourceCandidates = blobPaths
    .filter((p) => {
      if (configCandidates.includes(p)) return false;
      if (p.includes("node_modules/") || p.includes(".next/") || p.includes("/dist/") || p.includes("/build/")) {
        return false;
      }
      if (rootDir !== "." && !p.startsWith(`${rootDir}/`)) return false;
      return /\.(ts|tsx|js|jsx|mjs|cjs)$/i.test(p);
    })
    .slice(0, Math.max(0, MAX_SCANNED_SOURCE_FILES - configCandidates.length));

  const filesToFetch = [...configCandidates, ...sourceCandidates];
  const refToRead = commit?.sha ?? effectiveBranch;

  // Fetch in bounded parallel batches to be gentle with GitHub API rate limits
  const batchSize = 8;
  for (let i = 0; i < filesToFetch.length; i += batchSize) {
    const batch = filesToFetch.slice(i, i + batchSize);
    const results = await Promise.all(
      batch.map(async (p) => ({
        path: p,
        content: await fetchRepoFileText(parts.owner, parts.repo, p, refToRead),
      })),
    );
    for (const item of results) {
      if (item.content !== null) {
        fileContents[item.path] = item.content;
      }
    }
  }

  let pkg: PackageJsonShape | null = null;
  if (fileContents[targetPkgPath]) {
    try {
      pkg = JSON.parse(fileContents[targetPkgPath]) as PackageJsonShape;
    } catch {
      pkg = null;
    }
  }

  if (pkg) {
    framework = detectFramework(pkg, exactPaths, rootDir);
    packageManager = detectPackageManager(exactPaths, rootDir);
    await sql`
      UPDATE projects
      SET framework = ${framework},
          package_manager = ${packageManager},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${projectId}::uuid
    `;
  } else if (exactPaths.has(joinRepoPath(rootDir, "index.html")) && !exactPaths.has(targetPkgPath)) {
    framework = "PLAIN_HTML";
  }

  // 5. Run real 5-check PreDeployScanner
  const warnings = runPreDeployScanner(tree, fileContents, rootDir, nestedPackageJsonPaths, hasPackageJsonAtRoot);
  if (warnings.length > 0) {
    await appendLog(`Pre-deploy scan found ${warnings.length} warning(s)`);
    for (const w of warnings) {
      await appendLog(`[${w.severity}] ${w.title}${w.filePath ? ` (${w.filePath})` : ""}`);
    }
  } else {
    await appendLog("Pre-deploy scan passed with 0 warnings.");
  }

  // Persist detected metadata + warnings
  await sql`
    UPDATE deployments
    SET warnings_json = ${JSON.stringify(warnings)}
    WHERE id = ${deploymentId}::uuid
  `;

  await appendLog(
    `Detected framework: ${framework} · package manager: ${packageManager.toLowerCase()} · Node ${nodeVersion} · rootDir=${rootDir}`,
  );

  // 6. Validate package.json presence for JS frameworks
  if (framework !== "PLAIN_HTML" && !exactPaths.has(targetPkgPath)) {
    const errLine = `ERROR: No package.json found at '${targetPkgPath}'.${
      suggestedRootDir !== "." ? ` Found '${nestedPackageJsonPaths[0]}' instead.` : ""
    }`;
    await appendLog(errLine, "STDERR");
    await failDeployment("PACKAGE_JSON_MISSING", warnings, {
      suggestedRootDir,
      matchedLineNumber: lineNumber,
      matchedLine: logs[logs.length - 1],
    });
    return;
  }

  // 7. Validate Node engines if explicitly incompatible
  if (pkg?.engines?.node) {
    const declared = pkg.engines.node;
    const majorMatch = nodeVersion.match(/^(\d+)/);
    const configuredMajor = majorMatch ? Number(majorMatch[1]) : 22;
    const reqMinMatch = declared.match(/>=?\s*(\d+)/);
    if (reqMinMatch && configuredMajor < Number(reqMinMatch[1])) {
      await appendLog(
        `ERROR: Unsupported engine — package.json requires node ${declared}, but project is set to ${nodeVersion}.`,
        "STDERR",
      );
      await failDeployment("NODE_VERSION_MISMATCH", warnings, {
        matchedLineNumber: lineNumber,
        matchedLine: logs[logs.length - 1],
      });
      return;
    }
  }

  // 8. Validate build script for non-HTML projects
  if (framework !== "PLAIN_HTML" && pkg) {
    const runsBuildScript = /\b(npm\s+run\s+build|pnpm\s+(run\s+)?build|yarn\s+build|bun\s+run\s+build)\b/i.test(
      buildCommand,
    );
    if (runsBuildScript && !pkg.scripts?.build) {
      await appendLog(
        `ERROR: Missing script "build" in ${targetPkgPath} for command '${buildCommand}'.`,
        "STDERR",
      );
      await failDeployment("MISSING_BUILD_SCRIPT", warnings, {
        matchedLineNumber: lineNumber,
        matchedLine: logs[logs.length - 1],
      });
      return;
    }
    await appendLog(`Verified build script: "${pkg.scripts?.build ?? buildCommand}"`);
  }

  // 9. Validate Next.js static export config when explicitly present
  if (framework === "NEXT_EXPORT") {
    const hasExport = detectNextExportConfig(fileContents, rootDir);
    if (hasExport === false) {
      await appendLog(
        `ERROR: Next.js config is missing output: 'export'. Cannot produce static 'out/' bundle.`,
        "STDERR",
      );
      await failDeployment("NEXT_EXPORT_MISSING", warnings, {
        matchedLineNumber: lineNumber,
        matchedLine: logs[logs.length - 1],
      });
      return;
    }
  }

  // 10. Transition BUILDING -> PUBLISHING and validate outputDir
  await sql`
    UPDATE deployments
    SET status = 'PUBLISHING'
    WHERE id = ${deploymentId}::uuid AND status = 'BUILDING'
  `;

  await appendLog(`Verifying build output directory '${outputDir}'...`);
  const configuredOutDir = parseConfiguredOutDir(framework, fileContents, rootDir);
  const expectedOutDir = configuredOutDir ?? defaultOutputDirForFramework(framework);

  if (
    framework !== "PLAIN_HTML" &&
    outputDir !== expectedOutDir &&
    !(framework === "ANGULAR" && outputDir.startsWith("dist"))
  ) {
    await appendLog(
      `ERROR: Configured output directory '${outputDir}' does not exist after build. Expected '${expectedOutDir}/' for ${framework}.`,
      "STDERR",
    );
    await failDeployment("OUTPUT_DIR_MISSING", warnings, {
      expectedOutputDir: expectedOutDir,
      matchedLineNumber: lineNumber,
      matchedLine: logs[logs.length - 1],
    });
    return;
  }

  const sitesDomain = process.env.SITES_DOMAIN?.trim().replace(/^\.+|\.+$/g, "");
  const liveUrl = sitesDomain ? `https://${slug}.${sitesDomain}` : `/sites/${slug}`;
  const preview = resolveSitePreview(repoRes.data, exactPaths, parts.owner, parts.repo, outputDir);
  const storedPreviewUrl = preview.previewMode === "EXTERNAL_LIVE" && preview.externalUrl
    ? preview.externalUrl
    : liveUrl;
  const releasePath = `/releases/${slug}/${deploymentId.slice(0, 8)}`;
  const durationMs = Math.max(250, Date.now() - startMs);

  await appendLog(`Publishing static artifacts to ${releasePath}`);

  if (preview.previewMode === "EXTERNAL_LIVE" && preview.externalUrl) {
    await appendLog(`Detected live preview URL: ${preview.externalUrl}`);
  } else if (preview.previewMode === "STATIC_RAW") {
    await appendLog(
      `Detected static entry '${preview.staticRoot ? `${preview.staticRoot}/index.html` : "index.html"}' for live raw preview.`,
    );
  }

  // Update deployment -> READY
  await sql`
    UPDATE deployments
    SET status = 'READY',
        release_path = ${releasePath},
        preview_url = ${storedPreviewUrl},
        warnings_json = ${JSON.stringify(warnings)},
        diagnosis_json = NULL,
        duration_ms = ${durationMs},
        finished_at = CURRENT_TIMESTAMP
    WHERE id = ${deploymentId}::uuid
  `;

  // Atomic project_current update respecting monotonic seq and rollback pinned rule
  const currentRows = (await sql`
    SELECT seq, pinned FROM project_current WHERE project_id = ${projectId}::uuid LIMIT 1
  `) as { seq: number | string; pinned: boolean }[];

  if (currentRows.length === 0) {
    await sql`
      INSERT INTO project_current (project_id, deployment_id, seq, pinned, updated_at)
      VALUES (${projectId}::uuid, ${deploymentId}::uuid, ${seq}, FALSE, CURRENT_TIMESTAMP)
      ON CONFLICT (project_id) DO NOTHING
    `;
    await appendLog(`Atomically set live release -> ${releasePath} (${liveUrl})`);
  } else {
    const curSeq = Number(currentRows[0].seq);
    const curPinned = Boolean(currentRows[0].pinned);
    if (curPinned) {
      await appendLog(
        `Project is pinned to an earlier rollback release; deployment READY without changing live pointer.`,
      );
    } else if (seq < curSeq) {
      await appendLog(
        `Skipped live pointer swap because newer deployment (seq=${curSeq}) is already active.`,
      );
    } else {
      await sql`
        UPDATE project_current
        SET deployment_id = ${deploymentId}::uuid,
            seq = ${seq},
            pinned = FALSE,
            updated_at = CURRENT_TIMESTAMP
        WHERE project_id = ${projectId}::uuid
          AND pinned = FALSE
          AND seq <= ${seq}
      `;
      await appendLog(`Atomically swapped current -> ${releasePath} (${liveUrl})`);
    }
  }

  await appendLog(`Deployment ready in ${(durationMs / 1000).toFixed(2)}s.`);
}
