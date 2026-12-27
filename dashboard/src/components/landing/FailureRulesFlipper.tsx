"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Terminal } from "lucide-react";

interface FailureRuleItem {
  code: string;
  summary: string;
  sampleLog: string;
  fix: string;
}

const EXPLAINED_ERRORS: FailureRuleItem[] = [
  {
    code: "OUTPUT_DIR_MISSING",
    summary: "Vite wrote to dist/ while project expects build/. Includes one-click fix.",
    sampleLog:
      "19: ✓ built in 10.12s\n20: ERROR: Configured output dir 'build' not found. Found 'dist/'.",
    fix: "Switch Output Directory from 'build' to 'dist' and redeploy.",
  },
  {
    code: "NEXT_EXPORT_MISSING",
    summary: "Next.js config is missing output: 'export' for static deployment.",
    sampleLog:
      "14: Error: 'next export' requires output: 'export' in next.config.\n15: Static directory 'out/' was not produced.",
    fix: "Add output: 'export' (and images: { unoptimized: true }) to next.config.",
  },
  {
    code: "IMPORT_CASE_OR_PATH_ERROR",
    summary: "Relative import casing does not match the actual file name on Linux.",
    sampleLog:
      "27: Could not resolve \"./components/NavBar\" from \"src/App.tsx\"\n28: Found on disk: src/components/navbar.tsx",
    fix: "Update the import path or rename the file so casing matches exactly.",
  },
  {
    code: "LOCKFILE_OUT_OF_SYNC",
    summary: "package.json and lockfile diverged, causing strict install to stop.",
    sampleLog:
      "08: npm error `npm ci` can only install packages when your package.json\n09: and package-lock.json are in sync.",
    fix: "Run npm install (or pnpm install) locally, commit the lockfile, and push.",
  },
  {
    code: "MISSING_ENV_VAR",
    summary: "Code references an undefined VITE_ / REACT_APP_ variable at build time.",
    sampleLog:
      "22: Error: Missing required environment variable VITE_API_URL\n23: at src/lib/client.ts:4",
    fix: "Add VITE_API_URL under Project Settings → Environment Variables and redeploy.",
  },
  {
    code: "OUT_OF_MEMORY",
    summary: "Build hit container RAM limits; points to bundle size or heavy assets.",
    sampleLog:
      "61: FATAL ERROR: Reached heap limit Allocation failed\n62: JavaScript heap out of memory (exit code 137)",
    fix: "Lazy-load heavy routes/charts or remove unused large dependencies.",
  },
];

export function FailureRulesFlipper() {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const reducedMotion = useReducedMotion();
  const active = EXPLAINED_ERRORS[selectedIndex];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) => (i + 1) % EXPLAINED_ERRORS.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) => (i - 1 + EXPLAINED_ERRORS.length) % EXPLAINED_ERRORS.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setSelectedIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setSelectedIndex(EXPLAINED_ERRORS.length - 1);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-fg">
            Failures explained in plain language
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            No more scrolling through 400-line stack traces. Every rule links the exact log line and fix.
          </p>
        </div>
        <Link
          href="/new"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline"
        >
          <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Scan a repository now →</span>
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Selectable rule list */}
        <div
          role="listbox"
          aria-label="Common build failure rules"
          tabIndex={0}
          onKeyDown={handleKeyDown}
          className="flex flex-col gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent lg:col-span-5"
        >
          {EXPLAINED_ERRORS.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => setSelectedIndex(idx)}
                className={`flex flex-col gap-1 rounded border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  isSelected
                    ? "border-accent bg-accent-soft/40"
                    : "border-border bg-surface hover:border-border-strong"
                }`}
              >
                <span className="font-mono text-[11px] font-medium text-fg">
                  {item.code}
                </span>
                <span className="text-xs leading-snug text-fg-muted">
                  {item.summary}
                </span>
              </button>
            );
          })}
        </div>

        {/* 3D Flip Detail Panel */}
        <div
          className="lg:col-span-7"
          style={{ perspective: "1200px" }}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.code}
              initial={reducedMotion ? false : { rotateY: 16, opacity: 0 }}
              animate={{ rotateY: 0, opacity: 1 }}
              exit={reducedMotion ? undefined : { rotateY: -16, opacity: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformStyle: "preserve-3d" }}
              className="flex h-full flex-col justify-between gap-4 rounded border border-border bg-surface p-5"
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-xs font-medium text-fg">
                    {active.code}
                  </span>
                  <span className="font-mono text-[11px] text-fg-muted">
                    Example diagnosis
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-fg">{active.summary}</p>

                <div className="overflow-x-auto rounded border border-border bg-bg p-3.5 font-mono text-xs leading-6 text-fg-muted">
                  <pre className="whitespace-pre-wrap">{active.sampleLog}</pre>
                </div>
              </div>

              <div className="rounded border border-accent/40 bg-accent-soft/40 p-3.5">
                <p className="font-mono text-[11px] font-medium uppercase tracking-wide text-accent">
                  Plain-language fix
                </p>
                <p className="mt-1 text-sm text-fg">{active.fix}</p>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
