"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

interface MeResponse {
  login: string;
  displayName?: string;
  avatarUrl?: string | null;
  authenticated?: boolean;
}

export function UserBadge() {
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.login === "string") {
          setMe(data as MeResponse);
        }
      })
      .catch(() => {
        // leave unauthenticated CTA
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setMe((prev) => (prev ? { ...prev, authenticated: false } : null));
      router.push("/");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  if (!me?.authenticated) {
    return (
      <Link
        href="/login"
        className="inline-flex h-8 shrink-0 items-center rounded bg-accent px-3 text-xs font-medium text-accent-fg transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Sign in
      </Link>
    );
  }

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Link
        href="/settings/tokens"
        className="hidden h-8 items-center gap-1.5 rounded border border-border bg-surface px-2.5 font-mono text-xs text-fg-muted transition-colors hover:border-border-strong hover:text-fg sm:inline-flex"
      >
        {me.avatarUrl && (
          <img
            src={me.avatarUrl}
            alt=""
            className="h-4 w-4 rounded-full object-cover"
          />
        )}
        <span>@{me.login}</span>
      </Link>
      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        aria-label="Sign out"
        title="Sign out"
        className="inline-flex h-8 items-center justify-center rounded border border-border bg-surface px-2 text-xs text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg disabled:opacity-50"
      >
        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
