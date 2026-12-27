import Link from "next/link";
import { ArrowRight, FolderGit2 } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { AppFooter } from "@/components/AppFooter";
import { Logo3D } from "@/components/Logo3D";
import { ScrollStageIndicator } from "@/components/landing/ScrollStageIndicator";
import { WhyKertexComparison } from "@/components/landing/WhyKertexComparison";
import { BreakItYourselfDemo } from "@/components/landing/BreakItYourselfDemo";
import { ScanYourRepoCard } from "@/components/landing/ScanYourRepoCard";
import { WhoItsForTabs } from "@/components/landing/WhoItsForTabs";
import { FrameworksShowcase } from "@/components/landing/FrameworksShowcase";
import { ScrollReveal3D } from "@/components/landing/ScrollReveal3D";

export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="landing" />
      <ScrollStageIndicator />

      <main className="relative flex-1">
        {/* Subtle architectural grid behind hero */}
        <div
          aria-hidden="true"
          className="bg-grid-subtle pointer-events-none absolute inset-x-0 top-0 h-[560px]"
        />

        <div className="relative mx-auto flex w-full max-w-[1200px] flex-col gap-8 px-4 py-6 md:px-6 md:py-8">
          {/* Hero Row: Copy Left, Large Free-Standing 3D K Right (50/50 split) */}
          <section className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            <div className="animate-fade-up flex min-w-0 flex-col gap-4 lg:col-span-6">
              <h1 className="text-balance text-[32px] font-semibold leading-[40px] tracking-tight text-fg md:text-[42px] md:leading-[50px]">
                Deploy your frontend, and if it fails, understand why.
              </h1>

              <p className="max-w-xl text-pretty text-[15px] leading-relaxed text-fg-muted">
                Catch build traps before deploy, and get plain-language fixes when builds fail.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/projects"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded bg-accent px-5 text-sm font-medium text-accent-fg transition-colors duration-100 hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
                >
                  <FolderGit2 className="h-4 w-4" aria-hidden="true" />
                  <span>Open Workspace</span>
                </Link>

                <Link
                  href="/new"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded border border-border bg-surface px-4 text-sm font-medium text-fg transition-colors duration-100 hover:border-border-strong hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent active:scale-[0.98]"
                >
                  <span>Import a GitHub repo</span>
                  <ArrowRight className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                </Link>
              </div>
            </div>

            <div className="animate-fade-up delay-150 flex items-center justify-center lg:col-span-6 lg:justify-end">
              <Logo3D size={520} className="w-[300px] sm:w-[400px] lg:w-[500px]" />
            </div>
          </section>

          {/* 1. Why Kertex? comparison toggle */}
          <ScrollReveal3D>
            <WhyKertexComparison />
          </ScrollReveal3D>

          {/* 2. Break it yourself interactive demo */}
          <ScrollReveal3D>
            <BreakItYourselfDemo />
          </ScrollReveal3D>

          {/* 3. Scan your repo -> /new?repo=owner/repo (no auto-deploy) */}
          <ScrollReveal3D>
            <ScanYourRepoCard />
          </ScrollReveal3D>

          {/* 4. Who it's for tabs */}
          <ScrollReveal3D>
            <WhoItsForTabs />
          </ScrollReveal3D>

          {/* Supported frameworks (compact reference) */}
          <ScrollReveal3D>
            <section className="flex flex-col gap-5 border-t border-border pt-8">
              <FrameworksShowcase />
            </section>
          </ScrollReveal3D>
        </div>
      </main>

      <AppFooter />
    </div>
  );
}
