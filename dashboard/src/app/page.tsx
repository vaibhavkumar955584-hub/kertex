import Link from "next/link";
import { AlertCircle, ArrowRight, Github } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { TiltCard3D } from "@/components/TiltCard3D";
import { apiClient, isLiveApiMode } from "@/lib/api-client";

export default function LandingPage() {
  const loginUrl = apiClient.getLoginUrl();
  const mockMode = !isLiveApiMode();

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="landing" />

      <main className="relative flex-1">
        {/* Subtle architectural grid behind hero */}
        <div
          aria-hidden="true"
          className="bg-grid-subtle pointer-events-none absolute inset-x-0 top-0 h-[520px]"
        />

        <div className="relative mx-auto flex w-full max-w-[1200px] flex-col gap-12 px-4 py-12 md:px-6 md:py-16">
          {/* Asymmetric Hero */}
          <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="animate-fade-up flex min-w-0 flex-col gap-5 lg:col-span-7">
              <h1 className="text-balance text-[30px] font-semibold leading-[38px] tracking-tight text-fg md:text-[40px] md:leading-[48px]">
                Deploy your frontend, and if it fails, understand why.
              </h1>

              <p className="max-w-prose text-pretty text-[15px] leading-relaxed text-fg-muted">
                Catch build traps before deploy, and get plain-language fixes when builds fail.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {mockMode ? (
                  <Link
                    href={loginUrl}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded bg-accent px-5 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Github className="h-4 w-4" aria-hidden="true" />
                    <span>Continue with GitHub</span>
                  </Link>
                ) : (
                  <a
                    href={loginUrl}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded bg-accent px-5 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <Github className="h-4 w-4" aria-hidden="true" />
                    <span>Continue with GitHub</span>
                  </a>
                )}

                <Link
                  href="/deployments/dpl_f92a7c1"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded border border-border bg-surface px-4 text-sm font-medium text-fg transition-colors hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span>See live Error Explainer demo</span>
                  <ArrowRight className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* 3D Interactive Error Explainer Preview Card */}
            <div className="animate-fade-up delay-150 min-w-0 lg:col-span-5">
              <TiltCard3D
                maxTilt={6}
                spotlightTint="failed"
                className="overflow-hidden rounded border border-border bg-surface"
              >
                <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-muted px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-fg">shopfront-vite</p>
                    <p className="truncate font-mono text-xs text-fg-muted">
                      main · e3b91f4 · dpl_f92a7c1
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-border bg-failed-soft px-2 py-0.5 text-xs font-medium text-failed-soft-fg">
                    <span className="h-1.5 w-1.5 rounded-full bg-failed" aria-hidden="true" />
                    <span>Failed</span>
                  </span>
                </div>

                <div className="flex flex-col gap-3 p-4">
                  <div className="tilt-depth-1 flex items-start gap-2.5 rounded border border-failed/60 bg-failed-soft p-3">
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

                  <div className="rounded border border-border bg-bg p-3 font-mono text-xs leading-5 text-fg-muted">
                    <div className="truncate">19: ✓ built in 10.12s</div>
                    <div className="truncate text-fg">
                      20: ERROR: &lsquo;build&rsquo; does not exist. Found &lsquo;dist/&rsquo;.
                    </div>
                  </div>

                  <div className="tilt-depth-2 flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <Link
                      href="/deployments/dpl_f92a7c1"
                      className="inline-flex h-8 items-center rounded bg-accent px-3 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover"
                    >
                      Set output dir to &ldquo;dist&rdquo;
                    </Link>
                    <span className="font-mono text-[11px] text-fg-muted">
                      Copy for AI Agent · .md · .json
                    </span>
                  </div>
                </div>
              </TiltCard3D>
            </div>
          </section>

          {/* Three-step explanation */}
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
                    Authorize read access and detect Vite, Next.js static export, CRA, Astro, or monorepo root folders automatically.
                  </p>
                </div>
                <div className="mt-4 truncate rounded-sm border border-border bg-bg px-3 py-2 font-mono text-xs text-fg-muted">
                  mchen-dev/shopfront-vite (main)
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
                  ✓ Live · https://kertex-marketing.kertex.app
                </div>
              </TiltCard3D>
            </div>
          </section>
        </div>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-fg-muted md:px-6">
          <span className="font-medium text-fg">Kertex</span>
          <div className="flex items-center gap-4">
            <Link href="/projects" className="transition-colors hover:text-fg">
              Projects
            </Link>
            <Link href="/deployments/dpl_f92a7c1" className="transition-colors hover:text-fg">
              Error Explainer demo
            </Link>
            <Link href="/settings/tokens" className="transition-colors hover:text-fg">
              Tokens
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
