"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { KeyRound, Trash2 } from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { apiClient } from "@/lib/api-client";
import type { CliToken } from "@/lib/types";

export default function TokensSettingsPage() {
  const [tokens, setTokens] = useState<CliToken[]>([]);
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiClient
      .listTokens()
      .then(setTokens)
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load access tokens.");
      })
      .finally(() => setLoading(false));
  }, []);

  const handleRevoke = async (id: string) => {
    setRevokingId(id);
    setError(null);
    try {
      await apiClient.revokeToken(id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke token.");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader active="tokens" />

      <main className="mx-auto flex w-full max-w-[900px] flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-fg">Access tokens</h1>
            <p className="mt-1 text-sm text-fg-muted">
              Scoped CLI and CI tokens authorized to deploy your Kertex projects.
            </p>
          </div>
          <Link
            href="/cli/approve"
            className="inline-flex h-9 shrink-0 items-center justify-center rounded border border-border bg-surface px-3.5 text-sm font-medium text-fg hover:bg-surface-muted"
          >
            CLI login approval
          </Link>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded border border-failed bg-failed-soft px-4 py-2.5 text-sm text-failed-soft-fg"
          >
            {error}
          </div>
        )}

        <section className="overflow-hidden rounded border border-border bg-surface">
          <div className="flex items-center justify-between border-b border-border bg-surface-muted px-4 py-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-fg-muted" aria-hidden="true" />
              <h2 className="text-[15px] font-semibold text-fg">Active tokens</h2>
            </div>
            <span className="font-mono text-xs text-fg-muted">{tokens.length} active</span>
          </div>

          {loading ? (
            <div className="h-32 animate-pulse bg-surface" />
          ) : tokens.length === 0 ? (
            <div className="p-8 text-center text-sm text-fg-muted">
              No active CLI tokens. Run <span className="font-mono text-fg">kertex login</span> to authorize a device.
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {tokens.map((token) => (
                <li
                  key={token.id}
                  className="flex flex-col justify-between gap-3 px-4 py-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-fg">{token.name}</span>
                      <span className="rounded-sm border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-fg-muted">
                        {token.prefix}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                      <span>Created {token.createdAt}</span>
                      <span>·</span>
                      <span>Last used {token.lastUsedAt ?? "never"}</span>
                      <span>·</span>
                      <span className="font-mono">{token.scopes.join(", ")}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={revokingId === token.id}
                    onClick={() => handleRevoke(token.id)}
                    className="inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded border border-border bg-surface px-3 text-xs font-medium text-failed transition-colors hover:bg-failed-soft disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{revokingId === token.id ? "Revoking..." : "Revoke"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
