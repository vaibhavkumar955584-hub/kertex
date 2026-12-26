"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export function UserBadge() {
  const [login, setLogin] = useState<string>("workspace");

  useEffect(() => {
    let active = true;
    fetch("/api/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.login === "string" && data.login.trim()) {
          setLogin(data.login.trim());
        }
      })
      .catch(() => {
        // Keep safe default label
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Link
      href="/settings/tokens"
      className="hidden h-8 items-center rounded border border-border bg-surface px-2.5 font-mono text-xs text-fg-muted transition-colors hover:border-border-strong hover:text-fg sm:inline-flex"
    >
      @{login}
    </Link>
  );
}
