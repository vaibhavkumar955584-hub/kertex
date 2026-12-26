import type {
  CliToken,
  CreateProjectInput,
  Deployment,
  DeploymentStage,
  DeviceAuthInfo,
  EnvVarEntry,
  GitHubRepo,
  Project,
  UpdateProjectInput,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ?? "";

export const isLiveApiMode = (): boolean => true;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...init?.headers,
    },
    credentials: "include",
    cache: "no-store",
  });

  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { code?: string; message?: string; error?: string };
      if (body.code) code = body.code;
      if (body.message) message = body.message;
      else if (body.error) message = body.error;
    } catch {
      // response body was not JSON
    }
    throw new ApiError(res.status, code, message);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

function buildDefaultStages(status: Deployment["status"]): DeploymentStage[] {
  if (status === "READY") {
    return [
      { name: "Queued", state: "completed" },
      { name: "Building", state: "completed" },
      { name: "Publishing", state: "completed" },
      { name: "Ready", state: "completed" },
    ];
  }
  if (status === "FAILED") {
    return [
      { name: "Queued", state: "completed" },
      { name: "Building", state: "failed" },
      { name: "Publishing", state: "pending" },
      { name: "Failed", state: "failed" },
    ];
  }
  if (status === "CANCELLED") {
    return [
      { name: "Queued", state: "completed" },
      { name: "Cancelled", state: "failed" },
      { name: "Publishing", state: "pending" },
      { name: "Ready", state: "pending" },
    ];
  }
  if (status === "TIMED_OUT") {
    return [
      { name: "Queued", state: "completed" },
      { name: "Timed out", state: "failed" },
      { name: "Publishing", state: "pending" },
      { name: "Ready", state: "pending" },
    ];
  }
  if (status === "PUBLISHING") {
    return [
      { name: "Queued", state: "completed" },
      { name: "Building", state: "completed" },
      { name: "Publishing", state: "active" },
      { name: "Ready", state: "pending" },
    ];
  }
  if (status === "BUILDING") {
    return [
      { name: "Queued", state: "completed" },
      { name: "Building", state: "active" },
      { name: "Publishing", state: "pending" },
      { name: "Ready", state: "pending" },
    ];
  }
  return [
    { name: "Queued", state: "active" },
    { name: "Building", state: "pending" },
    { name: "Publishing", state: "pending" },
    { name: "Ready", state: "pending" },
  ];
}

interface RemoteProject {
  id: string;
  name?: string;
  slug: string;
  repoFullName: string;
  defaultBranch: string;
  framework: Project["framework"];
  packageManager: Project["packageManager"];
  rootDir?: string;
  buildCmd?: string;
  buildCommand?: string;
  outputDir?: string;
  nodeVersion?: string;
  autoDeploy?: boolean;
  liveUrl?: string | null;
  latestStatus?: Project["latestStatus"];
  latestDeploymentId?: string;
  currentDeploymentId?: string | null;
  latestCommitSha?: string;
  latestCommitMessage?: string;
  updatedAt?: string;
  pinned?: boolean;
  pinnedDeploymentId?: string | null;
  envKeys?: string[];
}

function normalizeProject(p: RemoteProject): Project {
  return {
    id: p.id,
    slug: p.slug,
    repoFullName: p.repoFullName,
    defaultBranch: p.defaultBranch || "main",
    framework: p.framework || "VITE",
    packageManager: p.packageManager || "NPM",
    rootDir: p.rootDir || ".",
    buildCommand: p.buildCommand ?? p.buildCmd ?? "",
    outputDir: p.outputDir || "dist",
    nodeVersion: p.nodeVersion || "22.x",
    autoDeploy: p.autoDeploy ?? true,
    liveUrl: p.liveUrl ?? null,
    latestStatus: p.latestStatus ?? (p.currentDeploymentId ? "READY" : "QUEUED"),
    latestDeploymentId: p.latestDeploymentId ?? p.currentDeploymentId ?? "",
    latestCommitSha: p.latestCommitSha ?? "",
    latestCommitMessage: p.latestCommitMessage ?? "",
    updatedAt: p.updatedAt ?? "",
    pinnedDeploymentId: p.pinnedDeploymentId ?? (p.pinned ? p.currentDeploymentId ?? null : null),
    envKeys: p.envKeys ?? [],
  };
}

interface RemoteDeployment {
  id: string;
  projectId: string;
  projectSlug: string;
  branch: string;
  commitSha?: string;
  commitMessage?: string;
  triggeredBy?: Deployment["triggeredBy"];
  triggerSource?: string;
  status: Deployment["status"];
  createdAt: string;
  durationSeconds?: number;
  durationMs?: number | null;
  liveUrl?: string | null;
  previewUrl?: string | null;
  isLive?: boolean;
  isCurrent?: boolean;
  isPinned?: boolean;
  framework?: Deployment["framework"];
  packageManager?: Deployment["packageManager"];
  rootDir?: string;
  buildCommand?: string;
  buildCmd?: string;
  outputDir?: string;
  nodeVersion?: string;
  stages?: DeploymentStage[];
  logs?: string[];
  warnings?: Deployment["warnings"];
  diagnosis?: Deployment["diagnosis"];
  envKeys?: string[];
}

function normalizeDeployment(d: RemoteDeployment): Deployment {
  const trigger =
    d.triggeredBy ??
    (d.triggerSource === "cli"
      ? "cli"
      : d.triggerSource === "rollback"
        ? "rollback"
        : d.triggerSource === "manual"
          ? "manual"
          : "github-push");

  return {
    id: d.id,
    projectId: d.projectId,
    projectSlug: d.projectSlug,
    branch: d.branch || "main",
    commitSha: d.commitSha || "",
    commitMessage: d.commitMessage || "",
    triggeredBy: trigger,
    status: d.status,
    createdAt: d.createdAt,
    durationSeconds:
      d.durationSeconds ??
      (typeof d.durationMs === "number" ? Math.max(0, Math.round(d.durationMs / 1000)) : undefined),
    liveUrl: d.liveUrl ?? d.previewUrl ?? null,
    isLive: d.isLive ?? d.isCurrent ?? false,
    isPinned: d.isPinned ?? false,
    framework: d.framework ?? "VITE",
    packageManager: d.packageManager ?? "NPM",
    rootDir: d.rootDir || ".",
    buildCommand: d.buildCommand ?? d.buildCmd ?? "",
    outputDir: d.outputDir || "dist",
    nodeVersion: d.nodeVersion || "22.x",
    stages: d.stages && d.stages.length > 0 ? d.stages : buildDefaultStages(d.status),
    logs: Array.isArray(d.logs) ? d.logs : [],
    warnings: Array.isArray(d.warnings) ? d.warnings : [],
    diagnosis: d.diagnosis ?? null,
    envKeys: d.envKeys ?? [],
  };
}

interface RemoteRepo {
  id?: string;
  fullName: string;
  name?: string;
  defaultBranch?: string;
  isPrivate?: boolean;
  updatedAt?: string;
  detectedFramework?: GitHubRepo["detectedFramework"];
  detectedPackageManager?: GitHubRepo["detectedPackageManager"];
  suggestedRootDir?: string;
  suggestedBuildCommand?: string;
  suggestedOutputDir?: string;
  suggestedNodeVersion?: string;
  previewWarnings?: GitHubRepo["previewWarnings"];
}

function normalizeRepo(r: RemoteRepo): GitHubRepo {
  return {
    id: r.id ?? r.fullName,
    fullName: r.fullName,
    defaultBranch: r.defaultBranch ?? "main",
    isPrivate: r.isPrivate ?? false,
    updatedAt: r.updatedAt ?? "",
    detectedFramework: r.detectedFramework ?? "VITE",
    detectedPackageManager: r.detectedPackageManager ?? "NPM",
    suggestedRootDir: r.suggestedRootDir ?? ".",
    suggestedBuildCommand: r.suggestedBuildCommand ?? "npm run build",
    suggestedOutputDir: r.suggestedOutputDir ?? "dist",
    suggestedNodeVersion: r.suggestedNodeVersion ?? "22.x",
    previewWarnings: Array.isArray(r.previewWarnings) ? r.previewWarnings : [],
  };
}

interface RemoteToken {
  id: string;
  name: string;
  prefix?: string;
  tokenPrefix?: string;
  scopes?: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export const apiClient = {
  isLiveApiMode,

  getLoginUrl(): string {
    return API_BASE ? `${API_BASE}/api/auth/github` : "/projects";
  },

  async logout(): Promise<void> {
    await requestJson<void>("/api/auth/logout", { method: "POST" });
  },

  async listProjects(): Promise<Project[]> {
    const remote = await requestJson<RemoteProject[]>("/api/projects");
    return remote.map(normalizeProject);
  },

  async getProject(id: string): Promise<Project | null> {
    try {
      const remote = await requestJson<RemoteProject>(`/api/projects/${encodeURIComponent(id)}`);
      return normalizeProject(remote);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },

  async listRepos(owner?: string): Promise<GitHubRepo[]> {
    const qs = owner?.trim() ? `?owner=${encodeURIComponent(owner.trim())}` : "";
    const remote = await requestJson<RemoteRepo[]>(`/api/repos${qs}`);
    return remote.map(normalizeRepo);
  },

  async createProject(
    input: CreateProjectInput,
  ): Promise<{ project: Project; deployment: Deployment }> {
    const envMap: Record<string, string> = {};
    for (const row of input.envVars) {
      if (row.key.trim()) {
        envMap[row.key.trim()] = row.value;
      }
    }

    const created = await requestJson<RemoteProject | { project: RemoteProject; deployment: RemoteDeployment }>(
      "/api/projects",
      {
        method: "POST",
        body: JSON.stringify({
          name: input.slug,
          slug: input.slug,
          repoFullName: input.repoFullName,
          defaultBranch: input.defaultBranch,
          framework: input.framework,
          packageManager: input.packageManager,
          rootDir: input.rootDir || ".",
          buildCmd: input.buildCommand,
          outputDir: input.outputDir || "dist",
          nodeVersion: input.nodeVersion,
          autoDeploy: input.autoDeploy,
          envVars: envMap,
        }),
      },
    );

    if ("project" in created && "deployment" in created) {
      return {
        project: normalizeProject(created.project),
        deployment: normalizeDeployment(created.deployment),
      };
    }

    const project = normalizeProject(created);
    const deployment = await requestJson<RemoteDeployment>(
      `/api/projects/${encodeURIComponent(project.id)}/deployments`,
      {
        method: "POST",
        body: JSON.stringify({ branch: input.defaultBranch }),
      },
    );
    return { project, deployment: normalizeDeployment(deployment) };
  },

  async updateProject(id: string, input: UpdateProjectInput): Promise<Project> {
    const remote = await requestJson<RemoteProject>(
      `/api/projects/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify({
          framework: input.framework,
          rootDir: input.rootDir,
          buildCmd: input.buildCommand,
          outputDir: input.outputDir,
          nodeVersion: input.nodeVersion,
          autoDeploy: input.autoDeploy,
        }),
      },
    );
    return normalizeProject(remote);
  },

  async deleteProject(id: string): Promise<void> {
    await requestJson<void>(`/api/projects/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },

  async listEnvVars(projectId: string): Promise<EnvVarEntry[]> {
    return requestJson<EnvVarEntry[]>(`/api/projects/${encodeURIComponent(projectId)}/env`);
  },

  async saveEnvVars(
    projectId: string,
    vars: { key: string; value?: string }[],
  ): Promise<EnvVarEntry[]> {
    const variables: Record<string, string> = {};
    for (const v of vars) {
      if (v.key.trim() && v.value !== undefined) {
        variables[v.key.trim()] = v.value;
      }
    }
    return requestJson<EnvVarEntry[]>(`/api/projects/${encodeURIComponent(projectId)}/env`, {
      method: "PUT",
      body: JSON.stringify({ variables }),
    });
  },

  async listDeployments(projectId: string): Promise<Deployment[]> {
    const remote = await requestJson<RemoteDeployment[]>(
      `/api/projects/${encodeURIComponent(projectId)}/deployments`,
    );
    return remote.map(normalizeDeployment);
  },

  async getDeployment(id: string): Promise<Deployment | null> {
    try {
      const remote = await requestJson<RemoteDeployment>(
        `/api/deployments/${encodeURIComponent(id)}`,
      );
      return normalizeDeployment(remote);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
  },

  async triggerRedeploy(projectId: string): Promise<Deployment> {
    const remote = await requestJson<RemoteDeployment>(
      `/api/projects/${encodeURIComponent(projectId)}/deployments`,
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    );
    return normalizeDeployment(remote);
  },

  async cancelDeployment(id: string): Promise<Deployment> {
    const remote = await requestJson<RemoteDeployment>(
      `/api/deployments/${encodeURIComponent(id)}/cancel`,
      { method: "POST" },
    );
    return normalizeDeployment(remote);
  },

  async rollbackDeployment(id: string): Promise<Deployment> {
    const remote = await requestJson<RemoteDeployment>(
      `/api/deployments/${encodeURIComponent(id)}/rollback`,
      { method: "POST" },
    );
    return normalizeDeployment(remote);
  },

  async getDeviceAuth(userCode: string): Promise<DeviceAuthInfo> {
    return {
      userCode: userCode || "",
      clientName: "kertex-cli",
      hostname: "local terminal",
      scopes: ["projects:read", "deploy:write", "logs:read"],
      expiresInMinutes: 15,
    };
  },

  async approveDeviceCode(
    userCode: string,
    approve: boolean,
  ): Promise<{ status: "approved" | "denied" }> {
    await requestJson<void>("/api/cli/approve", {
      method: "POST",
      body: JSON.stringify({ userCode, approve }),
    });
    return { status: approve ? "approved" : "denied" };
  },

  async listTokens(): Promise<CliToken[]> {
    const remote = await requestJson<RemoteToken[]>("/api/tokens");
    return remote.map((t) => ({
      id: t.id,
      name: t.name,
      prefix: t.prefix ?? t.tokenPrefix ?? "",
      scopes: t.scopes ?? ["projects:read", "deploy:write", "logs:read"],
      createdAt: t.createdAt,
      lastUsedAt: t.lastUsedAt,
    }));
  },

  async revokeToken(id: string): Promise<void> {
    await requestJson<void>(`/api/tokens/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
};
