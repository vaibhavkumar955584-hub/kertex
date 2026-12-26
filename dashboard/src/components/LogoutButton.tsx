"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { apiClient } from "@/lib/api-client";

const HAS_EXTERNAL_API = Boolean(process.env.NEXT_PUBLIC_API_URL?.trim());

export function LogoutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  if (!HAS_EXTERNAL_API) return null;

  const handleLogout = async () => {
    setBusy(true);
    try {
      await apiClient.logout();
    } finally {
      setBusy(false);
      router.push("/");
    }
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      disabled={busy}
      aria-label="Sign out"
      title="Sign out"
      className="inline-flex h-8 items-center gap-1.5 rounded border border-border bg-surface px-2.5 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
    >
      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
      <span className="hidden sm:inline">{busy ? "Signing out..." : "Sign out"}</span>
    </button>
  );
}
