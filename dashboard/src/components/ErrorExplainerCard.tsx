"use client";

import { useState } from "react";
import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  Copy,
  Download,
  Wrench,
} from "lucide-react";
import {
  buildJsonErrorReport,
  buildMarkdownErrorReport,
  downloadTextFile,
} from "@/lib/error-report";
import { TiltCard3D } from "@/components/TiltCard3D";
import type { Deployment, QuickFixAction } from "@/lib/types";

interface ErrorExplainerCardProps {
  deployment: Deployment;
  onJumpToLine: (lineNumber: number) => void;
  onApplyQuickFix: (action: QuickFixAction, redeploy?: boolean) => Promise<void>;
}

function getCurrentSettingValue(deployment: Deployment, rawKey: string): string {
  const k = rawKey.trim();
  if (k === "outputDir" || k === "output_dir") return deployment.outputDir || "(empty)";
  if (k === "rootDir" || k === "root_dir") return deployment.rootDir || ".";
  if (k === "buildCommand" || k === "build_cmd" || k === "buildCmd") {
    return deployment.buildCommand || "(none)";
  }
  if (k === "nodeVersion" || k === "node_version") return deployment.nodeVersion || "(default)";
  return "(current)";
}

export function ErrorExplainerCard({
  deployment,
  onJumpToLine,
  onApplyQuickFix,
}: ErrorExplainerCardProps) {
  const diagnosis = deployment.diagnosis;
  const [copiedAgent, setCopiedAgent] = useState(false);
  const [confirmingFix, setConfirmingFix] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [fixApplied, setFixApplied] = useState(false);

  if (!diagnosis) return null;

  const handleCopyForAgent = async () => {
    const md = buildMarkdownErrorReport(deployment);
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedAgent(true);
    setTimeout(() => setCopiedAgent(false), 2200);
  };

  const handleDownloadMd = () => {
    const md = buildMarkdownErrorReport(deployment);
    downloadTextFile(
      `${deployment.projectSlug}-${deployment.id}-error-report.md`,
      md,
      "text/markdown;charset=utf-8",
    );
  };

  const handleDownloadJson = () => {
    const json = buildJsonErrorReport(deployment);
    downloadTextFile(
      `${deployment.projectSlug}-${deployment.id}-error-report.json`,
      json,
      "application/json;charset=utf-8",
    );
  };

  const handleConfirmQuickFix = async () => {
    if (!diagnosis.quickFixAction || fixing || fixApplied) return;
    setFixing(true);
    try {
      await onApplyQuickFix(diagnosis.quickFixAction, true);
      setFixApplied(true);
      setConfirmingFix(false);
    } catch {
      // parent displays errorBanner
    } finally {
      setFixing(false);
    }
  };

  return (
    <TiltCard3D
      maxTilt={2}
      spotlightTint="failed"
      className="overflow-hidden rounded border border-failed bg-surface"
    >
      <section aria-labelledby="error-explainer-heading" className="flex flex-col">
      {/* Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-failed-soft px-4 py-3">
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-failed" aria-hidden="true" />
          <h2
            id="error-explainer-heading"
            className="text-[15px] font-semibold text-failed-soft-fg"
          >
            Why this deployment failed
          </h2>
        </div>
        <span className="rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-xs text-fg-muted">
          {diagnosis.code}
        </span>
      </div>

      {/* Body */}
      <div className="flex flex-col gap-4 p-4 md:p-5">
        <div>
          <h3 className="text-base font-semibold text-fg">{diagnosis.title}</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
            {diagnosis.explanation}
          </p>
        </div>

        <div className="rounded border border-border bg-surface-muted p-3.5">
          <p className="text-xs font-medium text-fg">Suggested fix</p>
          <p className="mt-1 text-sm leading-relaxed text-fg-muted">
            {diagnosis.suggestedFix}
          </p>
          {diagnosis.matchedLine && (
            <pre className="mt-2.5 overflow-x-auto rounded-sm border border-border bg-bg px-3 py-2 font-mono text-xs text-fg">
              {diagnosis.matchedLineNumber ? `${diagnosis.matchedLineNumber}: ` : ""}
              {diagnosis.matchedLine}
            </pre>
          )}
        </div>

        {/* Inline Confirm & Redeploy Bar */}
        {diagnosis.quickFixAction && confirmingFix && !fixApplied && (
          <div className="flex flex-col justify-between gap-3 rounded border border-accent bg-accent-soft p-3.5 sm:flex-row sm:items-center">
            <div className="min-w-0 text-xs text-accent-soft-fg">
              <p className="font-semibold">Confirm configuration change &amp; redeploy</p>
              <p className="mt-1 font-mono">
                {diagnosis.quickFixAction.settingKey}:{" "}
                <span className="line-through opacity-75">
                  {getCurrentSettingValue(deployment, diagnosis.quickFixAction.settingKey)}
                </span>{" "}
                → <span className="font-semibold">{diagnosis.quickFixAction.suggestedValue}</span>
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={fixing}
                onClick={() => setConfirmingFix(false)}
                className="h-8 rounded border border-border bg-surface px-3 text-xs font-medium text-fg hover:bg-surface-muted disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={fixing}
                onClick={handleConfirmQuickFix}
                className="h-8 rounded bg-accent px-3 text-xs font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60"
              >
                {fixing ? "Applying & redeploying..." : "Confirm & Redeploy"}
              </button>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            {diagnosis.quickFixAction && !confirmingFix && (
              <button
                type="button"
                onClick={() => setConfirmingFix(true)}
                disabled={fixing || fixApplied}
                className={`inline-flex h-9 items-center gap-1.5 rounded px-3.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  fixApplied
                    ? "border border-border bg-ready-soft text-ready-soft-fg"
                    : "bg-accent text-accent-fg hover:bg-accent-hover"
                }`}
              >
                {fixApplied ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>
                      Applied: {diagnosis.quickFixAction.settingKey} = &ldquo;
                      {diagnosis.quickFixAction.suggestedValue}&rdquo;
                    </span>
                  </>
                ) : (
                  <>
                    <Wrench className="h-4 w-4" aria-hidden="true" />
                    <span>{diagnosis.quickFixAction.label}</span>
                  </>
                )}
              </button>
            )}

            {diagnosis.matchedLineNumber && (
              <button
                type="button"
                onClick={() => onJumpToLine(diagnosis.matchedLineNumber!)}
                className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-3 text-sm font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <ArrowDownToLine className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                <span>Jump to line #{diagnosis.matchedLineNumber}</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyForAgent}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-3 text-sm font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              {copiedAgent ? (
                <>
                  <Check className="h-4 w-4 text-ready" aria-hidden="true" />
                  <span>Copied for AI Agent</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                  <span>Copy for AI Agent</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadMd}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-2.5 font-mono text-xs font-medium text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Download Markdown error report"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>.md</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-border bg-surface px-2.5 font-mono text-xs font-medium text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              title="Download JSON error report"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>.json</span>
            </button>
          </div>
        </div>

        <p className="text-xs text-fg-muted">
          Secrets and environment variable values are automatically redacted from exported reports.
        </p>
      </div>
      </section>
    </TiltCard3D>
  );
}
