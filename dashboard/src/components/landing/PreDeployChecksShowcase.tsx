"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

const PRE_DEPLOY_CHECKS = [
  {
    title: "Secrets & .env leaks",
    detail: "Flags committed .env files, private keys, and API tokens before shipping.",
  },
  {
    title: "Hardcoded localhost URLs",
    detail: "Catches http://localhost and 127.0.0.1 calls that break in production.",
  },
  {
    title: "Linux import case mismatches",
    detail: "Spots ./Nav vs ./nav imports that work locally but fail on Linux.",
  },
  {
    title: "Nested package.json",
    detail: "Detects monorepo subfolders like frontend/ or client/ automatically.",
  },
  {
    title: "Missing lockfiles",
    detail: "Warns when builds fall back to unpinned installs without a lockfile.",
  },
];

export function PreDeployChecksShowcase() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inView = useInView(containerRef, { once: true, amount: 0.3 });
  const reducedMotion = useReducedMotion();

  const shouldDraw = inView || Boolean(reducedMotion);

  return (
    <div ref={containerRef} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[11px] uppercase tracking-wide text-fg-muted">
          Pre-deploy scan checks
        </span>
        <span className="rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-[11px] text-fg-muted">
          Illustration
        </span>
      </div>

      <div className="relative overflow-hidden rounded">
        {/* Single horizontal hairline indigo scan sweep */}
        {!reducedMotion && (
          <motion.div
            aria-hidden="true"
            initial={{ x: "-100%", opacity: 0 }}
            animate={
              inView
                ? { x: "100%", opacity: [0, 0.9, 0.9, 0] }
                : { x: "-100%", opacity: 0 }
            }
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-none absolute inset-y-0 left-0 z-10 w-1/3"
            style={{
              background:
                "linear-gradient(90deg, transparent 0%, var(--accent) 50%, transparent 100%)",
              opacity: 0.14,
            }}
          />
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {PRE_DEPLOY_CHECKS.map((check, idx) => (
            <div
              key={check.title}
              className="flex flex-col gap-1.5 rounded border border-border bg-surface-muted p-4"
            >
              <div className="flex items-center gap-1.5">
                <svg
                  className="h-3.5 w-3.5 shrink-0 text-ready"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <motion.circle
                    cx="8"
                    cy="8"
                    r="6.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                    animate={{ pathLength: shouldDraw ? 1 : 0 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.35,
                      delay: reducedMotion ? 0 : idx * 0.07,
                      ease: "easeOut",
                    }}
                  />
                  <motion.path
                    d="M5.2 8.2L7.1 10.1L10.8 6.2"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                    animate={{ pathLength: shouldDraw ? 1 : 0 }}
                    transition={{
                      duration: reducedMotion ? 0 : 0.28,
                      delay: reducedMotion ? 0 : idx * 0.07 + 0.14,
                      ease: "easeOut",
                    }}
                  />
                </svg>
                <h3 className="text-xs font-semibold text-fg">{check.title}</h3>
              </div>
              <p className="text-xs leading-relaxed text-fg-muted">{check.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
