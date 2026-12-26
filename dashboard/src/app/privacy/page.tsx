import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";

export default function PrivacyPolicyPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-12 md:px-6">
        <div className="flex flex-col gap-2 border-b border-border pb-5">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Privacy Policy</h1>
          <p className="text-xs font-mono text-fg-muted">Last updated: December 26, 2026</p>
        </div>

        <section className="flex flex-col gap-3 text-sm leading-relaxed text-fg-muted">
          <h2 className="text-base font-semibold text-fg">1. What We Collect</h2>
          <p>
            When you connect a repository or sign in with GitHub, Kertex stores your GitHub username,
            public profile details, repository URLs, branch names, deployment statuses, build logs,
            and any environment variables you explicitly add.
          </p>

          <h2 className="pt-2 text-base font-semibold text-fg">2. Encryption &amp; Secret Protection</h2>
          <p>
            All environment variable values are encrypted at rest with AES-256-GCM and are write-only
            in the dashboard API. Secrets and known credential patterns are automatically redacted from
            build logs and exported AI-agent error reports.
          </p>

          <h2 className="pt-2 text-base font-semibold text-fg">3. Free First Deploy &amp; GitHub Login</h2>
          <p>
            Your first project deployment is free to try. Creating additional projects requires signing
            in with GitHub so projects remain scoped to your account and protected from abuse.
          </p>

          <h2 className="pt-2 text-base font-semibold text-fg">4. Data Retention &amp; Deletion</h2>
          <p>
            Deleting a project removes its settings, environment variables, deployments, and logs from
            our database. You can revoke CLI access tokens at any time under{" "}
            <Link href="/settings/tokens" className="text-accent hover:underline">
              Tokens
            </Link>
            .
          </p>

          <h2 className="pt-2 text-base font-semibold text-fg">5. Cookies</h2>
          <p>
            We use essential cookies only: theme preference (<span className="font-mono">localStorage</span>),
            OAuth CSRF state protection, and signed HttpOnly session cookies when logged in with GitHub.
          </p>
        </section>
      </main>
    </div>
  );
}
