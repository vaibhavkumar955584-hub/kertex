"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { GraduationCap, Trophy, Users } from "lucide-react";

const AUDIENCES = [
  {
    id: "student",
    label: "Student",
    icon: GraduationCap,
    problem:
      "Your project works on your laptop, then fails on deploy with a cryptic error like a Linux import case mismatch or wrong output folder.",
    help:
      "Pre-deploy checks and plain-language explanations point directly to the log line and fix — plus you can export a secret-redacted report for an AI coding assistant.",
  },
  {
    id: "hackathon",
    label: "Hackathon team",
    icon: Trophy,
    problem:
      "A teammate pushes a quick change before demo time and accidentally breaks the build or forgets an environment variable.",
    help:
      "Deployment history, Readiness Score, and one-click rollback keep your working version safe while you compare what changed between deploys.",
  },
  {
    id: "club",
    label: "Club",
    icon: Users,
    problem:
      "Beginners keep hitting the same Vite, CRA, and Next.js static export setup mistakes and waiting on mentors to debug logs.",
    help:
      "Framework auto-detection catches common setup traps early. Automated browser checks and shared club dashboards are Coming soon.",
  },
] as const;

const GLIDE_EASE = [0.22, 1, 0.36, 1] as const;

export function WhoItsForTabs() {
  const [activeId, setActiveId] = useState<(typeof AUDIENCES)[number]["id"]>("student");
  const shouldReduceMotion = useReducedMotion();

  const current = AUDIENCES.find((a) => a.id === activeId) ?? AUDIENCES[0];

  return (
    <section
      id="who-its-for"
      aria-labelledby="who-heading"
      className="flex scroll-mt-28 flex-col gap-5 border-t border-border pt-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="who-heading" className="text-lg font-semibold tracking-tight text-fg">
            Who it&apos;s for
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            Built for people shipping frontends who want clear answers when something breaks.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Choose your use case"
          className="inline-flex flex-wrap gap-1 rounded border border-border bg-surface-muted p-1"
        >
          {AUDIENCES.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeId;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`tab-${item.id}`}
                aria-selected={active}
                aria-controls="who-tabpanel"
                onClick={() => setActiveId(item.id)}
                className={`relative inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-xs font-medium transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] ${
                  active ? "text-fg" : "text-fg-muted hover:text-fg"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="who-tab-pill"
                    transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: GLIDE_EASE }}
                    className="absolute inset-0 rounded-sm bg-surface shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <Icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div
        id="who-tabpanel"
        role="tabpanel"
        aria-labelledby={`tab-${current.id}`}
        className="rounded border border-border bg-surface p-5"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={current.id}
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={shouldReduceMotion ? undefined : { opacity: 0 }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.2, ease: GLIDE_EASE }}
            className="grid grid-cols-1 gap-4 md:grid-cols-2"
          >
            <motion.div
              initial={shouldReduceMotion ? false : { x: -10, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ duration: shouldReduceMotion ? 0 : 0.28, ease: GLIDE_EASE }}
              className="flex flex-col gap-1.5 rounded border border-border bg-surface-muted p-4"
            >
              <span className="font-mono text-[11px] font-medium text-fg-muted">
                The problem
              </span>
              <p className="text-sm leading-relaxed text-fg">{current.problem}</p>
            </motion.div>
            <motion.div
              initial={shouldReduceMotion ? false : { x: 10, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{
                duration: shouldReduceMotion ? 0 : 0.28,
                delay: shouldReduceMotion ? 0 : 0.04,
                ease: GLIDE_EASE,
              }}
              className="flex flex-col gap-1.5 rounded border border-accent/30 bg-accent-soft/50 p-4"
            >
              <span className="font-mono text-[11px] font-medium text-accent">
                How Kertex helps
              </span>
              <p className="text-sm leading-relaxed text-fg">{current.help}</p>
            </motion.div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
