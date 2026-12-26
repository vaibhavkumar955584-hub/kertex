import type { Deployment, ErrorDiagnosis, PreDeployWarning } from "./types";

export interface ReadinessDeduction {
  code: string;
  pointsLost: number;
  reason: string;
  fixHint: string;
}

export type ReadinessGrade = "A" | "B" | "C" | "D" | "F";

export interface ReadinessScore {
  score: number;
  grade: ReadinessGrade;
  deductions: ReadinessDeduction[];
}

export interface ConfigChange {
  key: string;
  before: string;
  after: string;
}

export interface DeploymentComparison {
  hasBaseline: boolean;
  baselineId: string | null;
  baselineCommitSha: string | null;
  commitChanged: boolean;
  configChanges: ConfigChange[];
  newWarnings: PreDeployWarning[];
  resolvedWarnings: PreDeployWarning[];
  durationDeltaSeconds: number | null;
  summary: string;
}

const WARNING_PENALTIES: Record<string, { points: number; defaultFix: string }> = {
  HARDCODED_SECRET: {
    points: 35,
    defaultFix: "Remove the secret from git, rotate it, and add it as an encrypted env var.",
  },
  COMMITTED_ENV_FILE: {
    points: 35,
    defaultFix: "Remove .env files from git, add .env* to .gitignore, and rotate any exposed keys.",
  },
  IMPORT_CASE_MISMATCH: {
    points: 20,
    defaultFix: "Match the exact filename casing in your import statements for Linux builds.",
  },
  LOCALHOST_URL: {
    points: 15,
    defaultFix: "Replace hardcoded localhost URLs with an environment variable (e.g. VITE_API_URL).",
  },
  HARDCODED_LOCALHOST_URL: {
    points: 15,
    defaultFix: "Replace hardcoded localhost URLs with an environment variable (e.g. VITE_API_URL).",
  },
  MISSING_LOCKFILE: {
    points: 10,
    defaultFix: "Commit package-lock.json, pnpm-lock.yaml, or yarn.lock for reproducible builds.",
  },
  NESTED_PACKAGE_JSON: {
    points: 15,
    defaultFix: "Set Root Directory in project settings to the folder containing package.json.",
  },
  MULTIPLE_LOCKFILES: {
    points: 5,
    defaultFix: "Keep only one lockfile matching your package manager to avoid install drift.",
  },
};

const DIAGNOSIS_PENALTIES: Record<string, number> = {
  NEXT_EXPORT_MISSING: 25,
  OUTPUT_DIR_MISSING: 20,
  WRONG_OUTPUT_DIR: 20,
  MISSING_BUILD_SCRIPT: 15,
  IMPORT_CASE_OR_PATH_ERROR: 20,
  MISSING_PACKAGE_JSON: 15,
};

function computeGrade(score: number): ReadinessGrade {
  if (score >= 90) return "A";
  if (score >= 80) return "B";
  if (score >= 70) return "C";
  if (score >= 60) return "D";
  return "F";
}

export function computeReadinessScore(
  warnings: PreDeployWarning[],
  diagnosis?: ErrorDiagnosis | null,
  autoDeploy = true,
): ReadinessScore {
  const deductions: ReadinessDeduction[] = [];
  const seenWarningCodes = new Set<string>();

  for (const w of warnings) {
    const code = w.code.toUpperCase();
    if (seenWarningCodes.has(`${code}:${w.filePath ?? ""}`)) continue;
    seenWarningCodes.add(`${code}:${w.filePath ?? ""}`);

    const rule = WARNING_PENALTIES[code];
    if (rule) {
      deductions.push({
        code,
        pointsLost: rule.points,
        reason: w.title,
        fixHint: w.detail || rule.defaultFix,
      });
    } else if (w.severity === "CRITICAL") {
      deductions.push({
        code,
        pointsLost: 25,
        reason: w.title,
        fixHint: w.detail,
      });
    } else if (w.severity === "WARNING") {
      deductions.push({
        code,
        pointsLost: 10,
        reason: w.title,
        fixHint: w.detail,
      });
    }
  }

  if (diagnosis?.code) {
    const dCode = diagnosis.code.toUpperCase();
    const alreadyDeducted = deductions.some((d) => d.code === dCode);
    if (!alreadyDeducted) {
      const points = DIAGNOSIS_PENALTIES[dCode] ?? 15;
      deductions.push({
        code: dCode,
        pointsLost: points,
        reason: diagnosis.title,
        fixHint: diagnosis.suggestedFix,
      });
    }
  }

  if (!autoDeploy) {
    deductions.push({
      code: "AUTO_DEPLOY_OFF",
      pointsLost: 5,
      reason: "Auto-deploy is disabled",
      fixHint: "Enable auto-deploy in project settings to ship automatically on push.",
    });
  }

  const totalLost = deductions.reduce((sum, d) => sum + d.pointsLost, 0);
  const score = Math.max(0, Math.min(100, 100 - totalLost));

  return {
    score,
    grade: computeGrade(score),
    deductions,
  };
}

function warningKey(w: PreDeployWarning): string {
  return `${w.code.toUpperCase()}::${w.filePath ?? ""}`;
}

export function compareDeployments(
  current: Deployment,
  lastReady: Deployment | null,
): DeploymentComparison {
  if (!lastReady) {
    return {
      hasBaseline: false,
      baselineId: null,
      baselineCommitSha: null,
      commitChanged: false,
      configChanges: [],
      newWarnings: current.warnings,
      resolvedWarnings: [],
      durationDeltaSeconds: null,
      summary: "No prior green deployment to compare against yet.",
    };
  }

  const commitChanged =
    Boolean(current.commitSha && lastReady.commitSha) &&
    current.commitSha !== lastReady.commitSha;

  const configChanges: ConfigChange[] = [];
  const fields: { key: string; before: string; after: string }[] = [
    { key: "framework", before: lastReady.framework, after: current.framework },
    { key: "branch", before: lastReady.branch, after: current.branch },
    { key: "rootDir", before: lastReady.rootDir || ".", after: current.rootDir || "." },
    { key: "buildCommand", before: lastReady.buildCommand || "(none)", after: current.buildCommand || "(none)" },
    { key: "outputDir", before: lastReady.outputDir || ".", after: current.outputDir || "." },
    { key: "nodeVersion", before: lastReady.nodeVersion, after: current.nodeVersion },
  ];

  for (const f of fields) {
    if (f.before !== f.after) {
      configChanges.push(f);
    }
  }

  const baselineWarnKeys = new Set(lastReady.warnings.map(warningKey));
  const currentWarnKeys = new Set(current.warnings.map(warningKey));

  const newWarnings = current.warnings.filter((w) => !baselineWarnKeys.has(warningKey(w)));
  const resolvedWarnings = lastReady.warnings.filter((w) => !currentWarnKeys.has(warningKey(w)));

  const durationDeltaSeconds =
    current.durationSeconds != null && lastReady.durationSeconds != null
      ? current.durationSeconds - lastReady.durationSeconds
      : null;

  const parts: string[] = [];
  if (commitChanged) {
    parts.push(`commit ${lastReady.commitSha.slice(0, 7)} → ${current.commitSha.slice(0, 7)}`);
  }
  if (configChanges.length > 0) {
    parts.push(`${configChanges.length} config change${configChanges.length === 1 ? "" : "s"}`);
  }
  if (newWarnings.length > 0) {
    parts.push(`${newWarnings.length} new warning${newWarnings.length === 1 ? "" : "s"}`);
  }

  const summary =
    parts.length > 0
      ? `Since last green deploy (${lastReady.id.slice(0, 8)}): ${parts.join(", ")}.`
      : `Same commit and configuration as last green deploy (${lastReady.id.slice(0, 8)}).`;

  return {
    hasBaseline: true,
    baselineId: lastReady.id,
    baselineCommitSha: lastReady.commitSha,
    commitChanged,
    configChanges,
    newWarnings,
    resolvedWarnings,
    durationDeltaSeconds,
    summary,
  };
}
