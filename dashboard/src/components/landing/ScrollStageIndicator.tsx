"use client";

import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

const STAGES = [
  { id: "why-kertex", label: "Check" },
  { id: "break-it-demo", label: "Build" },
  { id: "scan-your-repo", label: "Fix" },
  { id: "who-its-for", label: "Live" },
] as const;

export function ScrollStageIndicator() {
  const [activeIndex, setActiveIndex] = useState(0);
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    const update = () => {
      const marker = window.scrollY + window.innerHeight * 0.35;
      let nextIdx = 0;
      for (let i = 0; i < STAGES.length; i++) {
        const el = document.getElementById(STAGES[i].id);
        if (el && el.offsetTop <= marker) {
          nextIdx = i;
        }
      }
      setActiveIndex(nextIdx);
    };

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const jumpTo = (id: string, idx: number) => {
    setActiveIndex(idx);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: shouldReduceMotion ? "auto" : "smooth", block: "start" });
    }
  };

  return (
    <nav
      aria-label="Page progress"
      className="sticky top-[57px] z-20 border-b border-border bg-bg/90 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-2 md:px-6">
        <div className="flex items-center gap-1 sm:gap-2" role="list">
          {STAGES.map((stage, idx) => {
            const active = idx === activeIndex;
            const passed = idx < activeIndex;
            return (
              <div key={stage.id} className="flex items-center gap-1 sm:gap-2" role="listitem">
                <button
                  type="button"
                  onClick={() => jumpTo(stage.id, idx)}
                  className={`relative inline-flex h-7 items-center gap-1.5 rounded-sm px-2 font-mono text-[11px] transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] ${
                    active
                      ? "bg-accent-soft font-medium text-accent-soft-fg"
                      : passed
                        ? "text-fg hover:bg-surface-muted"
                        : "text-fg-muted hover:bg-surface-muted hover:text-fg"
                  }`}
                  aria-current={active ? "step" : undefined}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full transition-colors duration-100 ${
                      active ? "bg-accent" : passed ? "bg-ready" : "bg-border-strong"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{stage.label}</span>
                </button>
                {idx < STAGES.length - 1 && (
                  <span className="h-px w-3 bg-border sm:w-6" aria-hidden="true" />
                )}
              </div>
            );
          })}
        </div>

        <div className="hidden h-1 w-24 overflow-hidden rounded-full bg-surface-muted sm:block" aria-hidden="true">
          <motion.div
            className="h-full bg-accent"
            initial={false}
            animate={{ scaleX: (activeIndex + 1) / STAGES.length }}
            style={{ transformOrigin: "left" }}
            transition={{ duration: shouldReduceMotion ? 0 : 0.25, ease: "easeOut" }}
          />
        </div>
      </div>
    </nav>
  );
}
