import type { Deployment, FrameworkType } from "./types";

const FRAMEWORK_LABEL: Record<FrameworkType, string> = {
  VITE: "Vite",
  NEXT_EXPORT: "Next.js (Static Export)",
  CRA: "Create React App",
  ANGULAR: "Angular",
  ASTRO: "Astro",
  PLAIN_HTML: "Plain HTML",
};

const SECRET_PATTERNS: RegExp[] = [
  /sk-[a-zA-Z0-9_-]{12,}/g,
  /AKIA[0-9A-Z]{16}/g,
  /ghp_[a-zA-Z0-9]{20,}/g,
  /(OPENAI_API_KEY|STRIPE_SECRET_KEY|DATABASE_URL|API_SECRET|JWT_SECRET)\s*=\s*[^\s"']+/gi,
];

export function redactSecrets(text: string): string {
  if (!text) return "";
  let out = text;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (match) => {
      const eq = match.indexOf("=");
      if (eq > 0) {
        return `${match.slice(0, eq)}=***REDACTED***`;
      }
      return "***REDACTED***";
    });
  }
  return out;
}

function getRelevantSnippet(logs: string[], matchedLineNumber?: number): string {
  if (!logs.length) return "(no log output captured)";
  const maxLines = 80;
  if (logs.length <= maxLines) {
    return logs.map((line, i) => `${i + 1}: ${line}`).join("\n");
  }
  let start = Math.max(0, logs.length - maxLines);
  if (matchedLineNumber && matchedLineNumber >= 1 && matchedLineNumber <= logs.length) {
    start = Math.max(0, matchedLineNumber - 25);
  }
  const end = Math.min(logs.length, start + maxLines);
  return logs
    .slice(start, end)
    .map((line, i) => `${start + i + 1}: ${line}`)
    .join("\n");
}

export function buildMarkdownErrorReport(deployment: Deployment): string {
  const d = deployment.diagnosis;
  const snippet = redactSecrets(getRelevantSnippet(deployment.logs, d?.matchedLineNumber));

  const lines: string[] = [
    "# Help me fix this failed frontend deployment",
    "",
    "My deployment on Kertex failed. Please inspect my repository, fix the root cause, and explain what you changed so the next deploy succeeds.",
    "",
    "## Project Configuration",
    `- **Project:** \`${deployment.projectSlug}\``,
    `- **Deployment ID:** \`${deployment.id}\``,
    `- **Branch / Commit:** \`${deployment.branch}\` @ \`${deployment.commitSha}\``,
    `- **Framework:** ${FRAMEWORK_LABEL[deployment.framework] ?? deployment.framework}`,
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
      `- **Summary:** ${redactSecrets(d.title)}`,
      `- **Likely Reason:** ${redactSecrets(d.explanation)}`,
      `- **Suggested Fix:** ${redactSecrets(d.suggestedFix)}`,
    );
    if (d.matchedLineNumber) {
      lines.push(`- **Log Line:** #${d.matchedLineNumber}`);
    }
    lines.push("");
  }

  if (deployment.warnings.length > 0) {
    lines.push("## Pre-Deploy Warnings");
    for (const w of deployment.warnings) {
      const pathPart = w.filePath ? ` (\`${w.filePath}\`)` : "";
      lines.push(`- **[${w.severity}] ${w.title}:** ${redactSecrets(w.detail)}${pathPart}`);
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

export function buildJsonErrorReport(deployment: Deployment): string {
  const d = deployment.diagnosis;
  const payload = {
    projectSlug: deployment.projectSlug,
    deploymentId: deployment.id,
    branch: deployment.branch,
    commitSha: deployment.commitSha,
    framework: deployment.framework,
    packageManager: deployment.packageManager,
    rootDir: deployment.rootDir,
    buildCommand: deployment.buildCommand,
    outputDir: deployment.outputDir,
    nodeVersion: deployment.nodeVersion,
    diagnosis: d
      ? {
          code: d.code,
          title: redactSecrets(d.title),
          explanation: redactSecrets(d.explanation),
          suggestedFix: redactSecrets(d.suggestedFix),
          matchedLineNumber: d.matchedLineNumber ?? null,
          matchedLine: d.matchedLine ? redactSecrets(d.matchedLine) : null,
          quickFixAction: d.quickFixAction ?? null,
        }
      : null,
    warnings: deployment.warnings.map((w) => ({
      code: w.code,
      severity: w.severity,
      title: redactSecrets(w.title),
      detail: redactSecrets(w.detail),
      filePath: w.filePath ?? null,
    })),
    logSnippet: redactSecrets(getRelevantSnippet(deployment.logs, d?.matchedLineNumber)),
    secretsRedacted: true,
  };

  return JSON.stringify(payload, null, 2);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
