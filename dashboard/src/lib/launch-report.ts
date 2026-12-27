import type { Deployment } from "./types";

export type LaunchStepStatus = "PASS" | "WARN" | "BLOCK" | "PENDING";

export interface LaunchStep {
  key: "check" | "build" | "preview" | "browser" | "promotion";
  label: string;
  status: LaunchStepStatus;
  reason: string;
}

export interface LaunchReport {
  overall: "READY_TO_PROMOTE" | "PROMOTED" | "BLOCKED" | "IN_PROGRESS";
  steps: LaunchStep[];
  summary: string;
}

/**
 * Pure TS mirror of the Proven Launch gate:
 * Check -> Build -> Private Preview -> Browser Test -> Promotion Decision
 */
export function buildLaunchReport(deployment: Deployment): LaunchReport {
  const criticalWarnings = deployment.warnings.filter((w) => w.severity === "CRITICAL");
  const warnCount = deployment.warnings.filter((w) => w.severity === "WARNING").length;

  // 1. Pre-deploy Check
  const checkStep: LaunchStep =
    criticalWarnings.length > 0
      ? {
          key: "check",
          label: "Check",
          status: "WARN",
          reason: `${criticalWarnings.length} critical pre-deploy finding${criticalWarnings.length === 1 ? "" : "s"} (${criticalWarnings[0].title}).`,
        }
      : warnCount > 0
        ? {
            key: "check",
            label: "Check",
            status: "WARN",
            reason: `${warnCount} non-blocking warning${warnCount === 1 ? "" : "s"} detected before build.`,
          }
        : {
            key: "check",
            label: "Check",
            status: "PASS",
            reason: "No secrets, localhost URLs, or import case mismatches found.",
          };

  // 2. Build
  let buildStep: LaunchStep;
  if (deployment.status === "QUEUED" || deployment.status === "BUILDING") {
    buildStep = {
      key: "build",
      label: "Build",
      status: "PENDING",
      reason:
        deployment.status === "QUEUED"
          ? "Waiting in build queue."
          : "Isolated build is currently running.",
    };
  } else if (deployment.status === "FAILED") {
    buildStep = {
      key: "build",
      label: "Build",
      status: "BLOCK",
      reason: deployment.diagnosis?.title ?? "Build failed before producing output.",
    };
  } else if (deployment.status === "CANCELLED") {
    buildStep = {
      key: "build",
      label: "Build",
      status: "BLOCK",
      reason: "Deployment was cancelled before completion.",
    };
  } else if (deployment.status === "TIMED_OUT") {
    buildStep = {
      key: "build",
      label: "Build",
      status: "BLOCK",
      reason: "Build exceeded the execution timeout limit.",
    };
  } else {
    buildStep = {
      key: "build",
      label: "Build",
      status: "PASS",
      reason: deployment.durationSeconds
        ? `Completed cleanly in ${deployment.durationSeconds}s.`
        : "Completed cleanly.",
    };
  }

  // 3. Private Preview
  let previewStep: LaunchStep;
  if (buildStep.status === "BLOCK") {
    previewStep = {
      key: "preview",
      label: "Private Preview",
      status: "BLOCK",
      reason: "Skipped because build did not succeed.",
    };
  } else if (buildStep.status === "PENDING") {
    previewStep = {
      key: "preview",
      label: "Private Preview",
      status: "PENDING",
      reason: "Waiting for build artifact.",
    };
  } else if (deployment.liveUrl) {
    previewStep = {
      key: "preview",
      label: "Private Preview",
      status: "PASS",
      reason: `Preview target ready at ${deployment.liveUrl}.`,
    };
  } else {
    previewStep = {
      key: "preview",
      label: "Private Preview",
      status: "WARN",
      reason: "No preview URL attached to this deployment.",
    };
  }

  // 4. Browser Test (honest: only passes if real check ran; otherwise pending/warn)
  let browserStep: LaunchStep;
  if (buildStep.status === "BLOCK") {
    browserStep = {
      key: "browser",
      label: "Browser Test",
      status: "BLOCK",
      reason: "Skipped because there is no built preview to load.",
    };
  } else if (buildStep.status === "PENDING" || deployment.status === "PUBLISHING") {
    browserStep = {
      key: "browser",
      label: "Browser Test",
      status: "PENDING",
      reason: "Waiting for preview to become reachable.",
    };
  } else {
    browserStep = {
      key: "browser",
      label: "Browser Test",
      status: "WARN",
      reason:
        "Headless Playwright check has not run for this release yet. Configure the VPS worker browser-check runner to enforce automatic page verification.",
    };
  }

  // 5. Promotion Decision
  let promotionStep: LaunchStep;
  if (deployment.status === "READY" && deployment.isLive) {
    promotionStep = {
      key: "promotion",
      label: "Promotion Decision",
      status: deployment.isPinned ? "WARN" : "PASS",
      reason: deployment.isPinned
        ? "Serving live (pinned via rollback — newer builds will not auto-overwrite)."
        : "Promoted to live release.",
    };
  } else if (buildStep.status === "BLOCK") {
    promotionStep = {
      key: "promotion",
      label: "Promotion Decision",
      status: "BLOCK",
      reason: "Promotion blocked — previous live release stays untouched.",
    };
  } else if (buildStep.status === "PENDING" || deployment.status === "PUBLISHING") {
    promotionStep = {
      key: "promotion",
      label: "Promotion Decision",
      status: "PENDING",
      reason: "Waiting for build and preview checks to finish.",
    };
  } else {
    promotionStep = {
      key: "promotion",
      label: "Promotion Decision",
      status: "WARN",
      reason: "Ready to review; browser verification not yet recorded.",
    };
  }

  const steps = [checkStep, buildStep, previewStep, browserStep, promotionStep];

  const overall: LaunchReport["overall"] =
    buildStep.status === "BLOCK"
      ? "BLOCKED"
      : buildStep.status === "PENDING" || deployment.status === "PUBLISHING"
        ? "IN_PROGRESS"
        : deployment.status === "READY" && deployment.isLive
          ? "PROMOTED"
          : "READY_TO_PROMOTE";

  const summary =
    overall === "BLOCKED"
      ? "Launch blocked before promotion so your live site stays safe."
      : overall === "IN_PROGRESS"
        ? "Deployment pipeline is in progress."
        : overall === "PROMOTED"
          ? "Release is currently serving live."
          : "Build succeeded; review checks before promoting.";

  return { overall, steps, summary };
}
