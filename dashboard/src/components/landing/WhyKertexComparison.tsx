"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";

type Mode = "without" | "with";

const RAW_LOG = [
  "14: vite v6.0.3 building for production...",
  "15: transforming (48) src/main.tsx",
  "16: dist/index.html                   0.42 kB",
  "17: dist/assets/index-B7k2a.css      18.3 kB",
  "18: dist/assets/index-B7k2a.js      142.8 kB",
  "19: ✓ built in 10.12s",
  "20: ERROR: publish directory 'build' not found",
  "21: Build exited with status 1",
];

const GLIDE_EASE = [0.22, 1, 0.36, 1] as const;

export function WhyKertexComparison() {
  const [mode, setMode] = useState<Mode>("with");
  const shouldReduceMotion = useReducedMotion();

  return (
    <section
      id="why-kertex"
      aria-labelledby="why-kertex-heading"
      className="flex scroll-mt-28 flex-col gap-5 border-t border-border pt-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="why-kertex-heading" className="text-lg font-semibold tracking-tight text-fg">
            Why Kertex?
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            The same broken Vite app, viewed two ways.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Compare deployment failure output"
          className="inline-flex rounded border border-border bg-surface-muted p-1"
        >
          <button
            type="button"
            role="tab"
            id="tab-without"
            aria-selected={mode === "without"}
            aria-controls="panel-comparison"
            onClick={() => setMode("without")}
            className={`relative inline-flex h-8 items-center rounded-sm px-3 text-xs font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] ${
              mode === "without" ? "text-fg" : "text-fg-muted hover:text-fg"
            }`}
          >
            {mode === "without" && (
              <motion.span
                layoutId="why-kertex-pill"
                transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: GLIDE_EASE }}
                className="absolute inset-0 rounded-sm bg-surface shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">Without pre-checks</span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-with"
            aria-selected={mode === "with"}
            aria-controls="panel-comparison"
            onClick={() => setMode("with")}
            className={`relative inline-flex h-8 items-center rounded-sm px-3 text-xs font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] ${
              mode === "with" ? "text-accent-fg" : "text-fg-muted hover:text-fg"
            }`}
          >
            {mode === "with" && (
              <motion.span
                layoutId="why-kertex-pill"
                transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: GLIDE_EASE }}
                className="absolute inset-0 rounded-sm bg-accent shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">With Kertex</span>
          </button>
        </div>
      </div>

      <div
        id="panel-comparison"
        role="tabpanel"
        aria-labelledby={mode === "without" ? "tab-without" : "tab-with"}
        className="overflow-hidden rounded border border-border bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted px-4 py-2.5">
          <span className="font-mono text-xs text-fg-muted">
            shopfront-vite · main · example failure
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[11px] text-fg-muted">
            <Clock className="h-3 w-3" aria-hidden="true" />
            <span>Automated browser check: Coming soon</span>
          </span>
        </div>

        <AnimatePresence mode="wait" initial={false}>
          {mode === "without" ? (
            <motion.div
              key="without"
              initial={shouldReduceMotion ? false : { opacity: 0, x: -14, scale: 0.985 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, x: 10, scale: 0.99 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: GLIDE_EASE }}
              className="p-4 sm:p-5"
            >
              <div className="rounded border border-border bg-bg p-4 font-mono text-xs leading-6 text-fg-muted">
                {RAW_LOG.map((line) => (
                  <div
                    key={line}
                    className={`truncate ${line.startsWith("20:") ? "text-failed" : ""}`}
                  >
                    {line}
                  </div>
                ))}
              </div>
              <p className="mt-3 text-xs text-fg-muted">
                You get an exit code and have to guess which setting or folder caused the failure.
              </p>
            </motion.div>
          ) : (
            <motion.div
              key="with"
              initial={shouldReduceMotion ? false : { opacity: 0, x: 14, scale: 0.985 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={shouldReduceMotion ? undefined : { opacity: 0, x: -10, scale: 0.99 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: GLIDE_EASE }}
              className="grid grid-cols-1 gap-4 p-4 sm:p-5 lg:grid-cols-12"
            >
              <div className="flex flex-col gap-3 lg:col-span-6">
                <div className="flex items-start gap-2.5 rounded border border-failed/50 bg-failed-soft p-3.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-failed" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-failed-soft-fg">
                      Cause: output folder mismatch
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-failed-soft-fg">
                      Vite wrote the build to <code className="font-mono">dist/</code>, but this project is configured to publish <code className="font-mono">build/</code>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded border border-ready/40 bg-ready-soft p-3.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ready" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ready-soft-fg">
                      Suggested fix
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-ready-soft-fg">
                      Change <code className="font-mono">outputDir</code> from <code className="font-mono">build</code> to <code className="font-mono">dist</code>, then redeploy.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 rounded border border-border bg-bg p-3.5 font-mono text-xs leading-6 text-fg-muted lg:col-span-6">
                <div>
                  <div className="mb-1 text-[11px] text-fg-muted">Exact log line</div>
                  <div className="truncate rounded-sm bg-failed-soft px-2 py-1 text-failed-soft-fg">
                    20: ERROR: publish directory &apos;build&apos; not found
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-[11px]">
                  <span>Rule: OUTPUT_DIR_MISSING</span>
                  <span>Exportable .md / .json report</span>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
