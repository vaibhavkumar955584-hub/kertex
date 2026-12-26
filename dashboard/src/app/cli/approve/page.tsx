"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Terminal, XCircle } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { apiClient } from "@/lib/api-client";
import type { DeviceAuthInfo } from "@/lib/types";

function CliApproveInner() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code")?.trim() ?? "";
  const [codeInput, setCodeInput] = useState(initialCode);
  const [info, setInfo] = useState<DeviceAuthInfo | null>(null);
  const [status, setStatus] = useState<"idle" | "approved" | "denied">("idle");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!initialCode) return;
    apiClient
      .getDeviceAuth(initialCode)
      .then(setInfo)
      .catch((err) => {
        setInfo(null);
        setError(err instanceof Error ? err.message : "Failed to load device code.");
      });
  }, [initialCode]);

  const handleLoadCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeInput.trim().toUpperCase();
    if (!cleaned) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.getDeviceAuth(cleaned);
      setInfo(res);
    } catch (err) {
      setInfo(null);
      setError(err instanceof Error ? err.message : "Invalid or expired device code.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (approved: boolean) => {
    if (!info) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiClient.approveDeviceCode(info.userCode, approved);
      setStatus(res.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit device decision.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 py-12">
      <div className="overflow-hidden rounded border border-border bg-surface">
        <div className="flex items-center gap-2.5 border-b border-border bg-surface-muted px-5 py-4">
          <Terminal className="h-4 w-4 text-accent" aria-hidden="true" />
          <h1 className="text-[15px] font-semibold text-fg">Approve CLI login</h1>
        </div>

        <div className="flex flex-col gap-5 p-5">
          {status === "approved" ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <CheckCircle2 className="h-8 w-8 text-ready" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-fg">CLI device authorized</h2>
              <p className="text-sm text-fg-muted">
                You can close this tab and return to your terminal. A scoped access token has been issued.
              </p>
              <Link
                href="/settings/tokens"
                className="mt-2 inline-flex h-9 items-center rounded border border-border bg-surface px-4 text-sm font-medium text-fg hover:bg-surface-muted"
              >
                Manage access tokens
              </Link>
            </div>
          ) : status === "denied" ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <XCircle className="h-8 w-8 text-failed" aria-hidden="true" />
              <h2 className="text-lg font-semibold text-fg">Login request denied</h2>
              <p className="text-sm text-fg-muted">
                No token was created for device code{" "}
                <span className="font-mono text-fg">{info?.userCode}</span>.
              </p>
              <Link
                href="/projects"
                className="mt-2 inline-flex h-9 items-center rounded border border-border bg-surface px-4 text-sm font-medium text-fg hover:bg-surface-muted"
              >
                Back to projects
              </Link>
            </div>
          ) : (
            <>
              <p className="text-sm text-fg-muted">
                Confirm that the code below matches what is shown in your terminal before granting access.
              </p>

              {!info ? (
                <form onSubmit={handleLoadCode} className="flex flex-col gap-3">
                  <label htmlFor="device-code" className="text-xs font-medium text-fg">
                    Device code
                  </label>
                  <input
                    id="device-code"
                    type="text"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="e.g. ABCD-1234"
                    className="h-10 rounded border border-border bg-bg px-3 font-mono text-sm tracking-widest text-fg placeholder:text-fg-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
                  />
                  <button
                    type="submit"
                    disabled={submitting || !codeInput.trim()}
                    className="h-10 rounded bg-accent text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60"
                  >
                    Continue
                  </button>
                </form>
              ) : (
                <div className="rounded border border-border bg-bg py-4 text-center">
                  <span className="font-mono text-2xl font-semibold tracking-widest text-fg">
                    {info.userCode}
                  </span>
                  <p className="mt-1.5 font-mono text-xs text-fg-muted">
                    {info.clientName} · {info.hostname} · expires in {info.expiresInMinutes}m
                  </p>
                </div>
              )}

              {info && (
                <div className="rounded border border-border bg-surface-muted p-3.5">
                  <p className="text-xs font-medium text-fg">Requested scopes</p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {info.scopes.map((scope) => (
                      <li
                        key={scope}
                        className="rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-xs text-fg-muted"
                      >
                        {scope}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded border border-failed bg-failed-soft px-3.5 py-2.5 text-xs text-failed-soft-fg"
                >
                  {error}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={submitting || !info}
                  onClick={() => handleDecision(false)}
                  className="h-10 rounded border border-border bg-surface text-sm font-medium text-fg hover:bg-surface-muted disabled:opacity-60"
                >
                  Deny
                </button>
                <button
                  type="button"
                  disabled={submitting || !info}
                  onClick={() => handleDecision(true)}
                  className="h-10 rounded bg-accent text-sm font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60"
                >
                  Approve
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </main>
  );
}

export default function CliApprovePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <Suspense fallback={<div className="p-8 text-center text-sm text-fg-muted">Loading...</div>}>
        <CliApproveInner />
      </Suspense>
    </div>
  );
}
