"use client";

import { useRef, useState } from "react";
import {
  motion,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useTransform,
} from "framer-motion";
import { TiltCard3D } from "@/components/TiltCard3D";

interface StepItem {
  label: string;
  title: string;
  description: React.ReactNode;
  code: string;
  codeClassName: string;
  spotlightTint?: "accent" | "ready";
}

const STEPS: StepItem[] = [
  {
    label: "01 · Connect",
    title: "Pick a GitHub repository",
    description: (
      <>
        Enter any public <span className="font-mono">owner/repo</span> or browse by GitHub username to detect Vite, Next.js static export, CRA, Astro, or monorepo root folders automatically.
      </>
    ),
    code: "owner/repo (main)",
    codeClassName: "text-fg-muted",
  },
  {
    label: "02 · Scan & Build",
    title: "Catch traps before deploy",
    description:
      "Pre-deploy checks flag committed .env files, hardcoded localhost URLs, and Linux import case mismatches before building in isolation.",
    code: "NODE=22.x · npm run build → dist",
    codeClassName: "text-fg-muted",
  },
  {
    label: "03 · Explain & Ship",
    title: "Fix failures in seconds",
    description:
      "When a build fails, Kertex explains why in plain language, offers one-click config fixes, and exports redacted reports for your AI agent.",
    code: "✓ Live · /sites/kertex-marketing",
    codeClassName: "text-ready",
    spotlightTint: "ready",
  },
];

export function ThreeStepsTimeline() {
  const sectionRef = useRef<HTMLElement>(null);
  const shouldReduceMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [manualOverride, setManualOverride] = useState(false);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start 85%", "center 45%"],
  });

  const lineProgress = useTransform(scrollYProgress, [0, 1], [0, 1]);

  useMotionValueEvent(scrollYProgress, "change", (latest) => {
    if (shouldReduceMotion || manualOverride) return;
    if (latest < 0.36) {
      setActiveIndex(0);
    } else if (latest < 0.72) {
      setActiveIndex(1);
    } else {
      setActiveIndex(2);
    }
  });

  const selectStep = (index: number) => {
    setManualOverride(true);
    setActiveIndex(index);
  };

  return (
    <section
      id="how-it-works"
      ref={sectionRef}
      className="animate-fade-up delay-225 flex flex-col gap-5 border-t border-border pt-8"
    >
      <h2 className="text-lg font-semibold tracking-tight text-fg">
        Three steps from push to production
      </h2>

      <div className="relative">
        {/* Horizontal connecting hairline on md+ */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1000 4"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-10 top-5 hidden h-1 w-[calc(100%-5rem)] md:block"
        >
          <line
            x1="0"
            y1="2"
            x2="1000"
            y2="2"
            stroke="currentColor"
            strokeWidth="1"
            className="text-border"
          />
          <motion.line
            x1="0"
            y1="2"
            x2="1000"
            y2="2"
            stroke="currentColor"
            strokeWidth="1.5"
            className="text-accent"
            style={{
              pathLength: shouldReduceMotion ? 1 : lineProgress,
            }}
          />
        </svg>

        {/* Vertical connecting hairline on mobile */}
        <svg
          aria-hidden="true"
          viewBox="0 0 4 300"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-6 left-3 top-6 h-[calc(100%-3rem)] w-1 md:hidden"
        >
          <line
            x1="2"
            y1="0"
            x2="2"
            y2="300"
            stroke="currentColor"
            strokeWidth="1"
            className="text-border"
          />
          <motion.line
            x1="2"
            y1="0"
            x2="2"
            y2="300"
            stroke="currentColor"
            strokeWidth="1.5"
            className="text-accent"
            style={{
              pathLength: shouldReduceMotion ? 1 : lineProgress,
            }}
          />
        </svg>

        <div className="grid grid-cols-1 gap-4 pl-7 md:grid-cols-3 md:pl-0">
          {STEPS.map((step, index) => {
            const isActive = activeIndex === index;

            return (
              <motion.div
                key={step.label}
                role="button"
                tabIndex={0}
                aria-pressed={isActive}
                onClick={() => selectStep(index)}
                onFocus={() => selectStep(index)}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "touch") {
                    selectStep(index);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    selectStep(index);
                  }
                }}
                initial={false}
                animate={{
                  y: shouldReduceMotion ? 0 : isActive ? -4 : 0,
                }}
                transition={{ duration: 0.22, ease: "easeOut" }}
                className="group relative h-full cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <TiltCard3D
                  maxTilt={4}
                  spotlightTint={step.spotlightTint}
                  className={`rounded border bg-surface p-5 transition-colors duration-200 ${
                    isActive
                      ? "border-accent/60 shadow-[0_8px_24px_-16px_rgba(79,70,229,0.45)]"
                      : "border-border hover:border-border-strong"
                  }`}
                >
                  <div className="flex flex-1 flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-accent">{step.label}</span>
                      <span
                        aria-hidden="true"
                        className={`h-1.5 w-1.5 rounded-full transition-colors duration-200 ${
                          isActive ? "bg-accent" : "bg-border-strong"
                        }`}
                      />
                    </div>
                    <h3 className="text-[15px] font-semibold text-fg">{step.title}</h3>
                    <p className="text-[13px] leading-relaxed text-fg-muted">
                      {step.description}
                    </p>
                  </div>

                  <motion.div
                    initial={false}
                    animate={{
                      opacity: isActive || shouldReduceMotion ? 1 : 0.72,
                      y: shouldReduceMotion ? 0 : isActive ? 0 : 4,
                    }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                    className={`mt-4 truncate rounded-sm border bg-bg px-3 py-2 font-mono text-xs ${
                      isActive ? "border-accent/40" : "border-border"
                    } ${step.codeClassName}`}
                  >
                    {step.code}
                  </motion.div>
                </TiltCard3D>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
