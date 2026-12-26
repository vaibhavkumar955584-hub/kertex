import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FolderGit2,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { Logo3D } from "@/components/Logo3D";
import { TiltCard3D } from "@/components/TiltCard3D";

const FRAMEWORKS = [
  { name: "Vite", output: "dist" },
  { name: "Create React App", output: "build" },
  { name: "Angular", output: "dist/<app>/browser" },
  { name: "Astro", output: "dist" },
  { name: "Next.js Export", output: "out" },
  { name: "Plain HTML", output: "." },
];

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

const EXPLAINED_ERRORS = [
  {
    code: "OUTPUT_DIR_MISSING",
    summary: "Vite wrote to dist/ while project expects build/. Includes one-click fix.",
  },
  {
    code: "NEXT_EXPORT_MISSING",
    summary: "Next.js config is missing output: 'export' for static deployment.",
  },
  {
    code: "IMPORT_CASE_OR_PATH_ERROR",
    summary: "Relative import casing does not match the actual file name on Linux.",
  },
  {
    code: "LOCKFILE_OUT_OF_SYNC",
    summary: "package.json and lockfile diverged, causing strict install to stop.",
  },
  {
    code: "MISSING_ENV_VAR",
    summary: "Code references an undefined VITE_ / REACT_APP_ variable at build time.",
  },
  {
    code: "OUT_OF_MEMORY",
    summary: "Build hit container RAM limits; points to bundle size or heavy assets.",
  },
];

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="landing" />

      <main className="relative flex-1">
        {/* Subtle architectural grid behind hero */}
        <div
          aria-hidden="true"
          className="bg-grid-subtle pointer-events-none absolute inset-x-0 top-0 h-[560px]"
        />

        <div className="relative mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-4 py-10 md:px-6 md:py-12">
          {/* Hero Row: Copy Left, Solid 3D K Emblem Exact Right */}
          <section className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="animate-fade-up flex min-w-0 flex-col gap-5 lg:col-span-7">
              <h1 className="text-balance text-[32px] font-semibold leading-[40px] tracking-tight text-fg md:text-[42px] md:leading-[50px]">
                Deploy your frontend, and if it fails, understand why.
              </h1>

              <p className="max-w-xl text-pretty text-[15px] leading-relaxed text-fg-muted">
                Catch build traps before deploy, and get plain-language fixes when builds fail.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/projects"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded bg-accent px-5 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <FolderGit2 className="h-4 w-4" aria-hidden="true" />
                  <span>Open Workspace</span>
                </Link>

                <Link
                  href="/new"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded border border-border bg-surface px-4 text-sm font-medium text-fg transition-colors hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span>Import a GitHub repo</span>
                  <ArrowRight className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="animate-fade-up delay-150 flex items-center justify-center py-2 lg:col-span-5 lg:justify-end">
              <Logo3D size={340} className="w-[220px] sm:w-[270px] lg:w-[340px]" />
            </div>
          </section>

          {/* Horizontal Full-Width Error Explainer Showcase */}
          <section aria-label="Error Explainer preview" className="animate-fade-up delay-150">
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
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border bg-failed-soft px-2 py-0.5 text-xs font-medium text-failed-soft-fg">
                  <span className="h-1.5 w-1.5 rounded-full bg-failed" aria-hidden="true" />
                  <span>Failed</span>
                </span>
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

                  <div className="tilt-depth-2 flex flex-wrap items-center gap-3">
                    <Link
                      href="/new"
                      className="inline-flex h-8 items-center rounded bg-accent px-3.5 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover"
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
                    <div className="truncate">18: dist/assets/index-B7k2a.js   142.8 kB</div>
                    <div className="truncate">19: ✓ built in 10.12s</div>
                    <div className="truncate text-fg">
                      20: ERROR: &lsquo;build&rsquo; does not exist. Found &lsquo;dist/&rsquo;.
                    </div>
                  </div>
                </div>
              </div>
            </TiltCard3D>
          </section>

          {/* Three Steps */}
          <section
            id="how-it-works"
            className="animate-fade-up delay-225 flex flex-col gap-5 border-t border-border pt-8"
          >
            <h2 className="text-lg font-semibold tracking-tight text-fg">
              Three steps from push to production
            </h2>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <TiltCard3D
                maxTilt={4}
                className="rounded border border-border bg-surface p-5"
              >
                <div className="flex flex-1 flex-col gap-2">
                  <span className="font-mono text-xs text-accent">01 · Connect</span>
                  <h3 className="text-[15px] font-semibold text-fg">Pick a GitHub repository</h3>
                  <p className="text-[13px] leading-relaxed text-fg-muted">
                    Enter any public <span className="font-mono">owner/repo</span> or browse by GitHub username to detect Vite, Next.js static export, CRA, Astro, or monorepo root folders automatically.
                  </p>
                </div>
                <div className="mt-4 truncate rounded-sm border border-border bg-bg px-3 py-2 font-mono text-xs text-fg-muted">
                  owner/repo (main)
                </div>
              </TiltCard3D>

              <TiltCard3D
                maxTilt={4}
                className="rounded border border-border bg-surface p-5"
              >
                <div className="flex flex-1 flex-col gap-2">
                  <span className="font-mono text-xs text-accent">02 · Scan &amp; Build</span>
                  <h3 className="text-[15px] font-semibold text-fg">Catch traps before deploy</h3>
                  <p className="text-[13px] leading-relaxed text-fg-muted">
                    Pre-deploy checks flag committed .env files, hardcoded localhost URLs, and Linux import case mismatches before building in isolation.
                  </p>
                </div>
                <div className="mt-4 truncate rounded-sm border border-border bg-bg px-3 py-2 font-mono text-xs text-fg-muted">
                  NODE=22.x · npm run build → dist
                </div>
              </TiltCard3D>

              <TiltCard3D
                maxTilt={4}
                spotlightTint="ready"
                className="rounded border border-border bg-surface p-5"
              >
                <div className="flex flex-1 flex-col gap-2">
                  <span className="font-mono text-xs text-accent">03 · Explain &amp; Ship</span>
                  <h3 className="text-[15px] font-semibold text-fg">Fix failures in seconds</h3>
                  <p className="text-[13px] leading-relaxed text-fg-muted">
                    When a build fails, Kertex explains why in plain language, offers one-click config fixes, and exports redacted reports for your AI agent.
                  </p>
                </div>
                <div className="mt-4 truncate rounded-sm border border-border bg-bg px-3 py-2 font-mono text-xs text-ready">
                  ✓ Live · /sites/kertex-marketing
                </div>
              </TiltCard3D>
            </div>
          </section>

          {/* Exploration: Supported Frameworks & Pre-Deploy Checks */}
          <section className="flex flex-col gap-5 border-t border-border pt-8">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight text-fg">
                  Zero-config framework detection
                </h2>
                <p className="mt-1 text-sm text-fg-muted">
                  Auto-detects your stack and lockfile priority (`pnpm`, `yarn`, `npm`), with full manual overrides.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-fg-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-ready" aria-hidden="true" />
                <span>5 pre-deploy checks built in</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {FRAMEWORKS.map((fw) => (
                <div
                  key={fw.name}
                  className="flex flex-col gap-1 rounded border border-border bg-surface px-3.5 py-3 transition-colors hover:border-border-strong"
                >
                  <span className="text-xs font-semibold text-fg">{fw.name}</span>
                  <span className="truncate font-mono text-[11px] text-fg-muted">
                    out: {fw.output}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {PRE_DEPLOY_CHECKS.map((check) => (
                <div
                  key={check.title}
                  className="flex flex-col gap-1.5 rounded border border-border bg-surface-muted p-4"
                >
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-ready" aria-hidden="true" />
                    <h3 className="text-xs font-semibold text-fg">{check.title}</h3>
                  </div>
                  <p className="text-xs leading-relaxed text-fg-muted">{check.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Exploration: Common Failures Kertex Explains */}
          <section className="flex flex-col gap-5 border-t border-border pt-8">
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

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {EXPLAINED_ERRORS.map((item) => (
                <div
                  key={item.code}
                  className="flex flex-col gap-1.5 rounded border border-border bg-surface p-4 transition-colors hover:border-border-strong"
                >
                  <span className="w-fit rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[11px] font-medium text-fg">
                    {item.code}
                  </span>
                  <p className="text-xs leading-relaxed text-fg-muted">{item.summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-fg-muted md:px-6">
          <div className="flex items-center gap-3">
            <span className="font-medium text-fg">Kertex</span>
            <span>·</span>
            <span>First project free · GitHub login for more</span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/projects" className="transition-colors hover:text-fg">
              Projects
            </Link>
            <Link href="/new" className="transition-colors hover:text-fg">
              Import repo
            </Link>
            <Link href="/settings/tokens" className="transition-colors hover:text-fg">
              Tokens
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-fg">
              Privacy
            </Link>
            <Link href="/terms" className="transition-colors hover:text-fg">
              Terms
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
