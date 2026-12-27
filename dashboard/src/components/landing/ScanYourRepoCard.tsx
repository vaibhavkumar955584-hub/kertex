"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Search } from "lucide-react";

const GLIDE_EASE = [0.22, 1, 0.36, 1] as const;

function parseOwnerRepo(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+)/i);
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, "");
    if (
      owner &&
      repo &&
      owner !== "." &&
      owner !== ".." &&
      repo !== "." &&
      repo !== ".." &&
      /^[A-Za-z0-9_.-]+$/.test(owner) &&
      /^[A-Za-z0-9_.-]+$/.test(repo)
    ) {
      return `${owner}/${repo}`;
    }
    return null;
  }

  const slugMatch = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    const owner = slugMatch[1];
    const repo = slugMatch[2].replace(/\.git$/i, "");
    if (owner !== "." && owner !== ".." && repo !== "." && repo !== "..") {
      return `${owner}/${repo}`;
    }
  }
  return null;
}

export function ScanYourRepoCard() {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [focused, setFocused] = useState(false);
  const [shakeTick, setShakeTick] = useState(0);
  const shouldReduceMotion = useReducedMotion();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = value.trim();
    if (!cleaned) {
      setError("Enter a GitHub repository like owner/repo.");
      setShakeTick((n) => n + 1);
      return;
    }
    const parsed = parseOwnerRepo(cleaned);
    if (!parsed) {
      setError("Use the format owner/repo or a https://github.com/owner/repo URL.");
      setShakeTick((n) => n + 1);
      return;
    }
    setError(null);
    setOpening(true);
    router.push(`/new?repo=${encodeURIComponent(parsed)}`);
  };

  return (
    <section
      id="scan-your-repo"
      aria-labelledby="scan-repo-heading"
      className="scroll-mt-28 border-t border-border pt-8"
    >
      <motion.div
        animate={
          shouldReduceMotion
            ? { y: 0 }
            : { y: focused ? -2 : 0 }
        }
        transition={{ duration: shouldReduceMotion ? 0 : 0.24, ease: GLIDE_EASE }}
        className={`rounded border bg-surface p-5 transition-colors duration-200 sm:p-6 ${
          focused ? "border-accent/60 shadow-sm" : "border-border"
        }`}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-lg">
            <h2 id="scan-repo-heading" className="text-lg font-semibold tracking-tight text-fg">
              Scan your repo
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              Opens the import screen with your repository filled in. Nothing deploys until you click Deploy.
            </p>
          </div>

          <motion.form
            key={shakeTick}
            initial={false}
            animate={
              shakeTick > 0 && !shouldReduceMotion
                ? { x: [0, -5, 5, -3, 3, 0] }
                : { x: 0 }
            }
            transition={{ duration: 0.28, ease: "easeInOut" }}
            onSubmit={handleSubmit}
            noValidate
            className="flex w-full max-w-lg flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={value}
                onFocus={() => setFocused(true)}
                onBlur={() => setFocused(false)}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="owner/repo"
                aria-label="GitHub repository in owner/repo format"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "scan-repo-error" : undefined}
                className={`h-10 w-full rounded border bg-bg pl-9 pr-3 font-mono text-sm text-fg placeholder:text-fg-muted focus:outline-none focus:ring-2 focus:ring-accent ${
                  error ? "border-failed" : "border-border"
                }`}
              />
            </div>

            <button
              type="submit"
              disabled={opening}
              className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded bg-accent px-4 text-sm font-medium text-accent-fg transition-colors duration-100 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98] disabled:opacity-60"
            >
              <span>{opening ? "Opening..." : "Open in import"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </motion.form>
        </div>

        {error && (
          <p id="scan-repo-error" role="alert" className="mt-2.5 text-xs text-failed md:text-right">
            {error}
          </p>
        )}
      </motion.div>
    </section>
  );
}
