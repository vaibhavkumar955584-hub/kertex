"use client";

import { useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";
import { ShieldCheck } from "lucide-react";
import { TiltCard3D } from "@/components/TiltCard3D";

interface FrameworkSpec {
  name: string;
  signal: string;
  buildCmd: string;
  output: string;
}

const FRAMEWORKS: FrameworkSpec[] = [
  {
    name: "Vite",
    signal: "vite.config.* or vite in dependencies",
    buildCmd: "npm run build",
    output: "dist",
  },
  {
    name: "Create React App",
    signal: "react-scripts in dependencies",
    buildCmd: "npm run build",
    output: "build",
  },
  {
    name: "Angular",
    signal: "angular.json at project root",
    buildCmd: "npm run build",
    output: "dist/<app>/browser",
  },
  {
    name: "Astro",
    signal: "astro.config.* or astro in dependencies",
    buildCmd: "npm run build",
    output: "dist",
  },
  {
    name: "Next.js Export",
    signal: "next.config.* with output: 'export'",
    buildCmd: "npm run build",
    output: "out",
  },
  {
    name: "Plain HTML",
    signal: "index.html with no framework package",
    buildCmd: "(none — serve static files)",
    output: ".",
  },
];

const INLINE_CODE_CLS =
  "rounded-sm border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[12px] text-fg";

const GLIDE_EASE = [0.22, 1, 0.36, 1] as const;

export function FrameworksShowcase() {
  const [selectedName, setSelectedName] = useState<string>(FRAMEWORKS[0].name);
  const gridRef = useRef<HTMLDivElement>(null);
  const inView = useInView(gridRef, { once: true, amount: 0.2 });
  const reducedMotion = useReducedMotion();
  const active = FRAMEWORKS.find((f) => f.name === selectedName) ?? FRAMEWORKS[0];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-fg">
            Zero-config framework detection
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            Auto-detects your stack and lockfile priority (
            <code className={INLINE_CODE_CLS}>pnpm</code>,{" "}
            <code className={INLINE_CODE_CLS}>yarn</code>,{" "}
            <code className={INLINE_CODE_CLS}>npm</code>
            ), with full manual overrides.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 font-mono text-xs text-fg-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-ready" aria-hidden="true" />
          <span>5 pre-deploy checks built in</span>
        </span>
      </div>

      <div
        ref={gridRef}
        style={{ perspective: "900px" }}
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
      >
        {FRAMEWORKS.map((fw, i) => {
          const isSelected = fw.name === selectedName;
          return (
            <motion.div
              key={fw.name}
              initial={false}
              animate={
                reducedMotion || inView
                  ? { opacity: 1, y: 0, rotateX: 0 }
                  : { opacity: 0.2, y: 12, rotateX: 4 }
              }
              transition={{
                duration: reducedMotion ? 0 : 0.36,
                delay: reducedMotion ? 0 : i * 0.055,
                ease: GLIDE_EASE,
              }}
            >
              <TiltCard3D
                maxTilt={6}
                spotlightTint="accent"
                className={`rounded border transition-colors ${
                  isSelected
                    ? "border-accent bg-accent-soft/40"
                    : "border-border bg-surface hover:border-border-strong"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedName(fw.name)}
                  onFocus={() => setSelectedName(fw.name)}
                  className="flex h-full w-full flex-col gap-1 rounded px-3.5 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span className="text-xs font-semibold text-fg">{fw.name}</span>
                  <span className="truncate font-mono text-[11px] text-fg-muted">
                    out: {fw.output}
                  </span>
                </button>
              </TiltCard3D>
            </motion.div>
          );
        })}
      </div>

      <div className="overflow-hidden rounded border border-border bg-surface">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={active.name}
            initial={reducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: reducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
            className="grid grid-cols-1 gap-4 px-4 py-3.5 sm:grid-cols-3"
          >
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-wide text-fg-muted">
                Detection signal
              </p>
              <p className="mt-1 truncate text-xs font-medium text-fg">
                {active.signal}
              </p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-wide text-fg-muted">
                Build command
              </p>
              <p className="mt-1 truncate font-mono text-xs text-fg">
                {active.buildCmd}
              </p>
            </div>
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-wide text-fg-muted">
                Output folder
              </p>
              <p className="mt-1 truncate font-mono text-xs text-accent">
                {active.output}
              </p>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}
