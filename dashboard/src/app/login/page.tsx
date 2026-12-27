import Link from "next/link";
import { AlertCircle, Github } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { KertexLogo } from "@/components/KertexLogo";

const ERROR_MESSAGES: Record<string, string> = {
  github_not_configured:
    "GitHub Sign-In is not configured on this deployment yet. Use Google Sign-In below, or add GITHUB_APP_CLIENT_ID and GITHUB_APP_CLIENT_SECRET in Vercel.",
  google_not_configured:
    "Google Sign-In is not configured on this deployment yet. Use GitHub Sign-In below, or add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel.",
  invalid_oauth_state:
    "Your sign-in session expired or did not match. Please try signing in again.",
  missing_oauth_code:
    "The sign-in provider did not return an authorization code. Please try again.",
  github_token_exchange_failed:
    "GitHub sign-in could not be completed. Verify the callback URL and try again.",
  github_user_fetch_failed:
    "Could not load your GitHub profile. Please try again.",
  suspended:
    "This account is suspended. Contact the platform administrator.",
};

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const errorKey = params.error?.trim();
  const errorMessage = errorKey ? ERROR_MESSAGES[errorKey] ?? "Sign-in failed. Please try again." : null;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-14">
        <div className="flex flex-col gap-6 rounded border border-border bg-surface p-7 shadow-sm">
          <div className="flex flex-col items-center gap-3 text-center">
            <KertexLogo size={40} />
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-fg">
                Sign in to Kertex
              </h1>
              <p className="mt-1 text-sm text-fg-muted">
                Get your own isolated workspace, env vars, and deployment history.
              </p>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-relaxed text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="flex flex-col gap-3">
            <a
              href="/api/auth/google"
              className="inline-flex h-10 w-full items-center justify-center gap-2.5 rounded border border-border-strong bg-surface px-4 text-sm font-medium text-fg transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <GoogleIcon />
              <span>Continue with Google</span>
            </a>

            <a
              href="/api/auth/github"
              className="inline-flex h-10 w-full items-center justify-center gap-2.5 rounded bg-accent px-4 text-sm font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <Github className="h-4 w-4" aria-hidden="true" />
              <span>Continue with GitHub</span>
            </a>
          </div>

          <p className="text-center text-xs leading-relaxed text-fg-muted">
            Your first project deploy is free. By continuing, you agree to our{" "}
            <Link href="/terms" className="text-fg underline-offset-2 hover:underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="text-fg underline-offset-2 hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </main>
    </div>
  );
}
