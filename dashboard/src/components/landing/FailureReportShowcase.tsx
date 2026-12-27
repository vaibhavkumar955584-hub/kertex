"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { AlertCircle, ArrowRight, RotateCcw } from "lucide-react";
import { TiltCard3D } from "@/components/TiltCard3D";

const LOG_LINES = [
  { id: 18, text: "18: dist/assets/index-B7k2a.js   142.8 kB", isError: false },
  { id: 19, text: "19: ✓ built in 10.12s", isError: false },
  { id: 20, text: "20: ERROR: 'build' does not exist. Found 'dist/'.", isError: true },
] as const;

export function FailureReportShowcase() {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const timersRef = useRef<number[]>([]);
  const hasAutoPlayedRef = useRef(false);
  const shouldReduceMotion = useReducedMotion();

  const isInView = useInView(wrapperRef, { once: true, amount: 0.35 });

  // 4 = final visible state (safe default for SSR & reduced motion)
  const [step, setStep] = useState<number>(4);

  const { scrollYProgress } = useScroll({
    target: wrapperRef,
    offset: ["start end", "center center"],
  });
  const rotateX = useTransform(scrollYProgress, [0, 1], [8, 0]);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const playSequence = useCallback(() => {
    clearTimers();
    if (shouldReduceMotion) {
      setStep(4);
      return;
    }

    setStep(0);
    timersRef.current.push(
      window.setTimeout(() => setStep(1), 180),
      window.setTimeout(() => setStep(2), 460),
      window.setTimeout(() => setStep(3), 760),
      window.setTimeout(() => setStep(4), 1120),
    );
  }, [clearTimers, shouldReduceMotion]);

  useEffect(() => {
    if (shouldReduceMotion) {
      clearTimers();
      setStep(4);
      return;
    }
    if (isInView && !hasAutoPlayedRef.current) {
      hasAutoPlayedRef.current = true;
      playSequence();
    }
  }, [isInView, shouldReduceMotion, clearTimers, playSequence]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const showFix = shouldReduceMotion || step >= 4;
  const highlightError = shouldReduceMotion || step >= 3;

  return (
    <section
      ref={wrapperRef}
      aria-label="Error Explainer preview"
      style={{ perspective: "1100px" }}
      className="animate-fade-up delay-150"
    >
      <motion.div
        style={{
          rotateX: shouldReduceMotion ? 0 : rotateX,
          transformOrigin: "center top",
        }}
      >
        <TiltCard3D
          maxTilt={2.5}
          spotlightTint="failed"
          className="overflow-hidden rounded border border-border bg-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted px-5 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
              <p className="truncate text-[14px] font-semibold text-fg">
                shopfront-vite
              </p>
              <span className="truncate font-mono text-xs text-fg-muted">
                main · e3b91f4 · example failure report
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={playSequence}
                className="inline-flex h-7 items-center gap-1.5 rounded border border-border bg-surface px-2.5 text-xs font-medium text-fg-muted transition-colors hover:border-border-strong hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                aria-label="Replay failure log sequence"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Replay</span>
              </button>

              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border bg-failed-soft px-2 py-0.5 text-xs font-medium text-failed-soft-fg">
                <span className="h-1.5 w-1.5 rounded-full bg-failed" aria-hidden="true" />
                <span>Failed</span>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 items-center gap-5 p-5 lg:grid-cols-12">
            <div className="flex min-w-0 flex-col gap-3 lg:col-span-6">
              <div className="tilt-depth-1 flex items-start gap-2.5 rounded border border-failed/60 bg-failed-soft p-3.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-failed" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-failed-soft-fg">
                    Output folder &lsquo;build&rsquo; was not found
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-failed-soft-fg">
                    Vite wrote to <span className="font-mono">dist/</span>, but this project expects{" "}
                    <span className="font-mono">build/</span>.
                  </p>
                </div>
              </div>

              {/* Example fix bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-border bg-surface-muted px-3 py-2">
                <span className="rounded-sm border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] font-medium text-fg-muted">
                  Example fix
                </span>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="text-fg-muted">outputDir:</span>
                  <AnimatePresence mode="wait" initial={false}>
                    {showFix ? (
                      <motion.span
                        key="dist"
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? undefined : { opacity: 0, y: -5 }}
                        transition={{ duration: 0.24, ease: "easeOut" }}
                        className="inline-flex items-center gap-1 rounded-sm border border-accent/40 bg-accent-soft px-1.5 py-0.5 text-accent-soft-fg"
                      >
                        dist/
                      </motion.span>
                    ) : (
                      <motion.span
                        key="build"
                        initial={shouldReduceMotion ? false : { opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={shouldReduceMotion ? undefined : { opacity: 0, y: -5 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="inline-flex items-center gap-1 rounded-sm border border-failed/40 bg-failed-soft px-1.5 py-0.5 text-failed-soft-fg line-through"
                      >
                        build/
                      </motion.span>
                    )}
                  </AnimatePresence>
                  <ArrowRight className="h-3 w-3 text-fg-muted" aria-hidden="true" />
                  <span className="text-[11px] text-fg-muted">
                    {showFix ? "matched Vite output" : "updating config…"}
                  </span>
                </div>
              </div>

              <div className="tilt-depth-2 flex flex-wrap items-center gap-3">
                <Link
                  href="/new"
                  className="inline-flex h-8 items-center rounded bg-accent px-3.5 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  Try with your repo
                </Link>
                <span className="font-mono text-[11px] text-fg-muted">
                  Secret-redacted · Copy for AI Agent · .md · .json
                </span>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <div className="rounded border border-border bg-bg p-3.5 font-mono text-xs leading-6 text-fg-muted">
                {LOG_LINES.map((line, index) => {
                  const isVisible = shouldReduceMotion || step >= index + 1;
                  const isHighlighted = line.isError && highlightError;

                  return (
                    <motion.div
                      key={line.id}
                      initial={false}
                      animate={{
                        opacity: isVisible ? 1 : 0.14,
                        y: isVisible ? 0 : 6,
                      }}
                      transition={{
                        duration: shouldReduceMotion ? 0 : 0.26,
                        ease: "easeOut",
                      }}
                      className={`truncate rounded-sm px-2 py-0.5 transition-colors duration-250 ${
                        isHighlighted
                          ? "bg-failed-soft text-failed-soft-fg"
                          : line.isError
                            ? "text-fg"
                            : ""
                      }`}
                    >
                      {line.text}
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </div>
        </TiltCard3D>
      </motion.div>
    </section>
  );
}
