"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertCircle, CheckCircle2, Loader2, RotateCcw, Wrench } from "lucide-react";

interface MistakeScenario {
  id: string;
  label: string;
  ruleCode: string;
  checkLine: string;
  failLine: string;
  explanation: string;
  fixLabel: string;
  before: string;
  after: string;
  passLine: string;
}

const SCENARIOS: MistakeScenario[] = [
  {
    id: "output-dir",
    label: "Wrong output folder",
    ruleCode: "OUTPUT_DIR_MISSING",
    checkLine: "Checking outputDir 'build/' after Vite build...",
    failLine: "ERROR: 'build' does not exist. Found 'dist/'.",
    explanation: "Vite outputs production files to dist/ by default, not build/.",
    fixLabel: "Set outputDir to dist",
    before: "outputDir: \"build\"",
    after: "outputDir: \"dist\"",
    passLine: "Verified dist/index.html — ready to publish.",
  },
  {
    id: "missing-env",
    label: "Missing env variable",
    ruleCode: "MISSING_ENV_VAR",
    checkLine: "Scanning code for VITE_ / REACT_APP_ references...",
    failLine: "ERROR: import.meta.env.VITE_API_URL is undefined.",
    explanation: "Your frontend reads VITE_API_URL, which is missing from project env vars.",
    fixLabel: "Add VITE_API_URL in Settings",
    before: "VITE_API_URL: (not set)",
    after: "VITE_API_URL: \"https://api.example.com\"",
    passLine: "Environment variable configured and masked in logs.",
  },
  {
    id: "case-mismatch",
    label: "Wrong file-name case",
    ruleCode: "IMPORT_CASE_OR_PATH_ERROR",
    checkLine: "Checking relative import casing for Linux...",
    failLine: "ERROR: Could not resolve './Header' (file is 'header.tsx').",
    explanation: "Windows and macOS ignore letter casing, but Linux builds fail when case differs.",
    fixLabel: "Match import to ./header",
    before: "import Header from './Header'",
    after: "import Header from './header'",
    passLine: "All relative imports match exact file casing.",
  },
];

type Phase = "checking" | "failed" | "fixing" | "passed";

const GLIDE_EASE = [0.22, 1, 0.36, 1] as const;

export function BreakItYourselfDemo() {
  const [scenarioId, setScenarioId] = useState(SCENARIOS[0].id);
  const [phase, setPhase] = useState<Phase>("failed");
  const timerRef = useRef<number | null>(null);
  const shouldReduceMotion = useReducedMotion();

  const scenario = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearTimer(), [clearTimer]);

  const selectScenario = (id: string) => {
    clearTimer();
    setScenarioId(id);
    if (shouldReduceMotion) {
      setPhase("failed");
      return;
    }
    setPhase("checking");
    timerRef.current = window.setTimeout(() => setPhase("failed"), 320);
  };

  const applyFix = () => {
    clearTimer();
    if (shouldReduceMotion) {
      setPhase("passed");
      return;
    }
    setPhase("fixing");
    timerRef.current = window.setTimeout(() => setPhase("passed"), 380);
  };

  const reset = () => {
    clearTimer();
    if (shouldReduceMotion) {
      setPhase("failed");
      return;
    }
    setPhase("checking");
    timerRef.current = window.setTimeout(() => setPhase("failed"), 320);
  };

  return (
    <section
      id="break-it-demo"
      aria-labelledby="break-it-heading"
      className="flex scroll-mt-28 flex-col gap-5 border-t border-border pt-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 id="break-it-heading" className="text-lg font-semibold tracking-tight text-fg">
              Break it yourself
            </h2>
            <span className="rounded-sm border border-border bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-medium text-fg-muted">
              Demo
            </span>
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            Pick a common mistake to see how Kertex catches it, explains why, and checks the fix.
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          className="inline-flex h-8 items-center gap-1.5 rounded border border-border bg-surface px-3 text-xs font-medium text-fg-muted transition-colors duration-100 hover:border-border-strong hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset demo</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Mistake picker */}
        <div
          role="radiogroup"
          aria-label="Choose a sample mistake"
          className="flex flex-col gap-2 lg:col-span-4"
        >
          {SCENARIOS.map((item) => {
            const active = item.id === scenario.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => selectScenario(item.id)}
                className={`relative flex flex-col items-start gap-1 overflow-hidden rounded border p-3.5 pl-4 text-left transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.99] ${
                  active
                    ? "border-accent bg-accent-soft text-accent-soft-fg"
                    : "border-border bg-surface text-fg hover:border-border-strong hover:bg-surface-muted"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mistake-active-bar"
                    transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: GLIDE_EASE }}
                    className="absolute inset-y-0 left-0 w-1 bg-accent"
                    aria-hidden="true"
                  />
                )}
                <span className="text-sm font-medium">{item.label}</span>
                <span className="font-mono text-[11px] opacity-80">{item.ruleCode}</span>
              </button>
            );
          })}
        </div>

        {/* Interactive check -> fail -> explain -> fix -> pass panel */}
        <div className="flex flex-col justify-between gap-4 rounded border border-border bg-surface p-5 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
            <span className="font-mono text-xs text-fg-muted">
              sample-app · local demo data
            </span>
            <motion.span
              key={phase}
              initial={shouldReduceMotion ? false : { opacity: 0.6, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.22, ease: GLIDE_EASE }}
              className={`inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium ${
                phase === "passed"
                  ? "border-ready/40 bg-ready-soft text-ready-soft-fg"
                  : phase === "failed"
                    ? "border-failed/40 bg-failed-soft text-failed-soft-fg"
                    : "border-border bg-surface-muted text-fg-muted"
              }`}
            >
              {phase === "checking" || phase === "fixing" ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : phase === "passed" ? (
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              ) : (
                <AlertCircle className="h-3 w-3" aria-hidden="true" />
              )}
              <span>
                {phase === "checking"
                  ? "Checking..."
                  : phase === "fixing"
                    ? "Re-checking..."
                    : phase === "passed"
                      ? "Passed"
                      : "Failed"}
              </span>
            </motion.span>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${scenario.id}-${phase}`}
              initial={shouldReduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.26, ease: GLIDE_EASE }}
              className="flex flex-col gap-3"
            >
              <div className="rounded border border-border bg-bg p-3.5 font-mono text-xs leading-6 text-fg-muted">
                <div>{scenario.checkLine}</div>
                {phase === "failed" && (
                  <div className="mt-1 rounded-sm bg-failed-soft px-2 py-0.5 text-failed-soft-fg">
                    {scenario.failLine}
                  </div>
                )}
                {phase === "passed" && (
                  <div className="mt-1 rounded-sm bg-ready-soft px-2 py-0.5 text-ready-soft-fg">
                    {scenario.passLine}
                  </div>
                )}
              </div>

              {phase === "failed" && (
                <div className="flex flex-col gap-2 rounded border border-border bg-surface-muted p-3.5">
                  <p className="text-xs leading-relaxed text-fg">{scenario.explanation}</p>
                  <code className="w-fit rounded-sm border border-border bg-bg px-2 py-1 font-mono text-xs text-failed-soft-fg line-through">
                    {scenario.before}
                  </code>
                </div>
              )}

              {phase === "passed" && (
                <div className="flex flex-col gap-2 rounded border border-ready/40 bg-ready-soft p-3.5">
                  <p className="text-xs font-medium text-ready-soft-fg">
                    Fix applied — check passed on local sample data.
                  </p>
                  <code className="w-fit rounded-sm border border-ready/40 bg-bg px-2 py-1 font-mono text-xs text-ready-soft-fg">
                    {scenario.after}
                  </code>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-xs text-fg-muted">
              {phase === "passed"
                ? "Try another mistake on the left."
                : "Simulated locally — no deploy is started."}
            </span>
            <button
              type="button"
              onClick={phase === "passed" ? reset : applyFix}
              disabled={phase === "checking" || phase === "fixing"}
              className="inline-flex h-9 items-center gap-2 rounded bg-accent px-4 text-xs font-medium text-accent-fg transition-colors duration-100 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] disabled:opacity-60"
            >
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{phase === "passed" ? "Break it again" : "Apply fix"}</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
