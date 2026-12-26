import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";

export default function TermsOfServicePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12 md:px-6">
        <div className="flex flex-col gap-2 border-b border-border pb-5">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Terms of Service</h1>
          <p className="text-xs font-mono text-fg-muted">Last updated: December 26, 2026</p>
        </div>

        <section className="flex flex-col gap-3 text-sm leading-relaxed text-fg-muted">
          <h2 className="text-base font-semibold text-fg">1. Free First Project &amp; Account Requirement</h2>
          <p>
            Kertex provides your first project deployment for free without requiring login. To deploy
            additional projects, manage webhooks, or maintain ongoing deployments, you must sign in with
            a valid GitHub account.
          </p>

          <h2 className="pt-2 text-base font-semibold text-fg">2. Acceptable Use</h2>
          <p>
            You agree not to deploy phishing pages, malware, credential harvesters, illegal content,
            cryptocurrency miners, or code intended to attack other systems or exhaust platform
            resources. Accounts violating this policy may be suspended immediately.
          </p>

          <h2 className="pt-2 text-base font-semibold text-fg">3. Public Repositories &amp; Frontend Variables</h2>
          <p>
            You are responsible for ensuring you have rights to any repository you import. Never place
            private backend secrets inside client-side environment variables (such as{" "}
            <span className="font-mono">VITE_*</span> or <span className="font-mono">NEXT_PUBLIC_*</span>),
            as they are exposed in built frontend code.
          </p>

          <h2 className="pt-2 text-base font-semibold text-fg">4. Service Availability</h2>
          <p>
            Kertex is provided &ldquo;as is&rdquo; without warranties of uninterrupted uptime. Please keep
            your source code backed up on GitHub. See our{" "}
            <Link href="/privacy" className="text-accent hover:underline">
              Privacy Policy
            </Link>{" "}
            for how your data is handled.
          </p>
        </section>
      </main>
    </div>
  );
}
