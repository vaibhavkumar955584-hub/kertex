export type DeploymentStatus =
  | "QUEUED"
  | "BUILDING"
  | "PUBLISHING"
  | "READY"
  | "FAILED"
  | "CANCELLED"
  | "TIMED_OUT";

export type FrameworkType =
  | "VITE"
  | "CRA"
  | "ANGULAR"
  | "ASTRO"
  | "NEXT_EXPORT"
  | "PLAIN_HTML";

export type PackageManager = "NPM" | "PNPM" | "YARN" | "BUN";

export type WarningSeverity = "INFO" | "WARNING" | "CRITICAL";

export interface PreDeployWarning {
  code: string;
  severity: WarningSeverity;
  title: string;
  detail: string;
  filePath?: string;
}

export interface QuickFixAction {
  label: string;
  settingKey: "rootDir" | "buildCommand" | "outputDir" | "nodeVersion";
  suggestedValue: string;
}

export interface ErrorDiagnosis {
  code: string;
  title: string;
  explanation: string;
  suggestedFix: string;
  matchedLineNumber?: number;
  matchedLine?: string;
  quickFixAction?: QuickFixAction;
}

export interface Project {
  id: string;
  slug: string;
  repoFullName: string;
  defaultBranch: string;
  framework: FrameworkType;
  packageManager: PackageManager;
  rootDir: string;
  buildCommand: string;
  outputDir: string;
  nodeVersion: string;
  autoDeploy: boolean;
  liveUrl: string | null;
  latestStatus: DeploymentStatus;
  latestDeploymentId: string;
  latestCommitSha: string;
  latestCommitMessage: string;
  updatedAt: string;
  pinnedDeploymentId?: string | null;
  envKeys: string[];
}

export interface GitHubRepo {
  id: string;
  fullName: string;
  defaultBranch: string;
  isPrivate: boolean;
  updatedAt: string;
  detectedFramework: FrameworkType;
  detectedPackageManager: PackageManager;
  suggestedRootDir: string;
  suggestedBuildCommand: string;
  suggestedOutputDir: string;
  suggestedNodeVersion: string;
  previewWarnings: PreDeployWarning[];
}

export interface DeploymentStage {
  name: "Queued" | "Building" | "Publishing" | "Ready" | "Failed" | "Cancelled" | "Timed out";
  state: "completed" | "active" | "failed" | "pending";
  startedAt?: string;
  duration?: string;
}

export interface Deployment {
  id: string;
  projectId: string;
  projectSlug: string;
  branch: string;
  commitSha: string;
  commitMessage: string;
  triggeredBy: "github-push" | "manual" | "rollback" | "cli";
  status: DeploymentStatus;
  createdAt: string;
  durationSeconds?: number;
  liveUrl?: string | null;
  isLive?: boolean;
  isPinned?: boolean;
  framework: FrameworkType;
  packageManager: PackageManager;
  rootDir: string;
  buildCommand: string;
  outputDir: string;
  nodeVersion: string;
  stages: DeploymentStage[];
  logs: string[];
  warnings: PreDeployWarning[];
  diagnosis?: ErrorDiagnosis | null;
  envKeys?: string[];
}

export interface EnvVarEntry {
  key: string;
  isSet: boolean;
  maskedValue: string;
  updatedAt: string;
}

export interface CliToken {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
}

export interface DeviceAuthInfo {
  userCode: string;
  clientName: string;
  hostname: string;
  scopes: string[];
  expiresInMinutes: number;
}

export interface CreateProjectInput {
  slug: string;
  repoFullName: string;
  defaultBranch: string;
  framework: FrameworkType;
  packageManager: PackageManager;
  rootDir: string;
  buildCommand: string;
  outputDir: string;
  nodeVersion: string;
  autoDeploy: boolean;
  envVars: { key: string; value: string }[];
}

export interface UpdateProjectInput {
  framework?: FrameworkType;
  rootDir?: string;
  buildCommand?: string;
  outputDir?: string;
  nodeVersion?: string;
  autoDeploy?: boolean;
}
