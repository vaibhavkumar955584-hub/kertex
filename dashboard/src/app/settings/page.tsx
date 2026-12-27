"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  FolderGit2,
  Github,
  KeyRound,
  LogOut,
  Save,
  Shield,
  Trash2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { ThemeToggle } from "@/components/ThemeToggle";

interface AccountProfile {
  authenticated: boolean;
  id?: string;
  login?: string;
  displayName?: string;
  email?: string | null;
  avatarUrl?: string | null;
  githubId?: number | null;
  status?: string;
  projectCount?: number;
  deploymentCount?: number;
}

export default function PersonalSettingsPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AccountProfile | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const [confirmLogin, setConfirmLogin] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/me", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: AccountProfile) => {
        if (!active) return;
        setProfile(data);
        if (data.displayName) setDisplayName(data.displayName);
      })
      .catch(() => {
        if (active) setProfile({ authenticated: false });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ displayName }),
      });
      const json = (await res.json()) as AccountProfile & { message?: string };
      if (!res.ok) {
        setSaveErr(json.message || "Failed to update profile.");
        return;
      }
      setProfile((prev) => (prev ? { ...prev, displayName: json.displayName } : prev));
      setSaveMsg("Profile updated.");
      router.refresh();
    } catch {
      setSaveErr("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.login) return;
    setDeleting(true);
    setDeleteErr(null);
    try {
      const res = await fetch("/api/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmLogin }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string };
      if (!res.ok) {
        setDeleteErr(json.message || "Could not delete account.");
        setDeleting(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setDeleteErr("Network error while deleting account.");
      setDeleting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />

      <main className="mx-auto flex w-full max-w-[900px] flex-1 flex-col gap-6 px-4 py-8 md:px-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            Account settings
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            Manage your profile, connected accounts, theme, access tokens, and security.
          </p>
        </div>

        {loading ? (
          <div className="flex flex-col gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-32 animate-pulse rounded border border-border bg-surface" />
            ))}
          </div>
        ) : !profile?.authenticated ? (
          <div className="flex flex-col items-center gap-4 rounded border border-border bg-surface p-10 text-center">
            <Shield className="h-8 w-8 text-fg-muted" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-semibold text-fg">Sign in to manage settings</h2>
              <p className="mt-1 text-sm text-fg-muted">
                Your profile, connected providers, and tokens are private to your account.
              </p>
            </div>
            <Link
              href="/login"
              className="inline-flex h-10 items-center justify-center rounded bg-accent px-5 text-sm font-medium text-accent-fg hover:bg-accent-hover"
            >
              Sign in
            </Link>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {/* 1. Profile */}
            <section className="overflow-hidden rounded border border-border bg-surface">
              <div className="border-b border-border bg-surface-muted px-5 py-3">
                <h2 className="text-sm font-semibold text-fg">Profile</h2>
              </div>
              <form onSubmit={handleSaveProfile} className="flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center gap-4">
                  {profile.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt=""
                      className="h-14 w-14 rounded-full border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-full border border-border bg-accent-soft font-mono text-lg font-semibold text-accent-soft-fg">
                      {(profile.displayName || profile.login || "U")[0].toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-medium text-fg">@{profile.login}</p>
                    <p className="text-xs text-fg-muted">
                      {profile.email || "No verified email linked"}
                    </p>
                    <span className="mt-1 inline-flex items-center gap-1 rounded-sm border border-ready/40 bg-ready-soft px-1.5 py-0.5 font-mono text-[11px] text-ready-soft-fg">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>{profile.status || "ACTIVE"}</span>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="displayName" className="text-xs font-medium text-fg">
                      Display name
                    </label>
                    <input
                      id="displayName"
                      type="text"
                      value={displayName}
                      onChange={(e) => {
                        setDisplayName(e.target.value);
                        setSaveMsg(null);
                        setSaveErr(null);
                      }}
                      maxLength={80}
                      className="h-9 rounded border border-border bg-bg px-3 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-accent"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-fg">Username</label>
                    <input
                      type="text"
                      value={`@${profile.login || ""}`}
                      disabled
                      className="h-9 rounded border border-border bg-surface-muted px-3 font-mono text-sm text-fg-muted"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="text-xs">
                    {saveMsg && <span className="text-ready">{saveMsg}</span>}
                    {saveErr && <span className="text-failed">{saveErr}</span>}
                  </div>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex h-9 items-center gap-1.5 rounded bg-accent px-4 text-xs font-medium text-accent-fg hover:bg-accent-hover disabled:opacity-60"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{saving ? "Saving..." : "Save changes"}</span>
                  </button>
                </div>
              </form>
            </section>

            {/* 2. Usage Overview */}
            <section className="grid grid-cols-2 gap-4">
              <div className="rounded border border-border bg-surface p-5">
                <span className="text-xs text-fg-muted">Your projects</span>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-fg">
                  {profile.projectCount ?? 0}
                </p>
                <Link
                  href="/projects"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <FolderGit2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open projects</span>
                </Link>
              </div>
              <div className="rounded border border-border bg-surface p-5">
                <span className="text-xs text-fg-muted">Total deployments</span>
                <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-fg">
                  {profile.deploymentCount ?? 0}
                </p>
                <Link
                  href="/new"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  <span>Deploy another repo</span>
                </Link>
              </div>
            </section>

            {/* 3. Connected Accounts & Preferences */}
            <section className="overflow-hidden rounded border border-border bg-surface">
              <div className="border-b border-border bg-surface-muted px-5 py-3">
                <h2 className="text-sm font-semibold text-fg">Connected accounts &amp; preferences</h2>
              </div>
              <div className="divide-y divide-border">
                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <Github className="h-5 w-5 text-fg" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-medium text-fg">GitHub</p>
                      <p className="text-xs text-fg-muted">
                        {profile.githubId != null
                          ? "Connected — your repositories load automatically on /new."
                          : "Connect GitHub to automatically list your account repositories."}
                      </p>
                    </div>
                  </div>
                  {profile.githubId != null ? (
                    <span className="inline-flex items-center gap-1 rounded-sm border border-ready/40 bg-ready-soft px-2 py-0.5 text-xs font-medium text-ready-soft-fg">
                      Connected
                    </span>
                  ) : (
                    <a
                      href="/api/auth/github"
                      className="inline-flex h-8 items-center gap-1.5 rounded border border-border-strong bg-surface px-3 text-xs font-medium text-fg hover:bg-surface-muted"
                    >
                      <Github className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Connect GitHub</span>
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <p className="text-sm font-medium text-fg">Appearance</p>
                    <p className="text-xs text-fg-muted">Switch between Light and Dark themes.</p>
                  </div>
                  <ThemeToggle />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div className="flex items-center gap-3">
                    <KeyRound className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-medium text-fg">CLI access tokens</p>
                      <p className="text-xs text-fg-muted">
                        Create or revoke tokens for the <code className="font-mono">kertex</code> CLI.
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/settings/tokens"
                    className="inline-flex h-8 items-center rounded border border-border bg-surface px-3 text-xs font-medium text-fg hover:bg-surface-muted"
                  >
                    Manage tokens
                  </Link>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                  <div>
                    <p className="text-sm font-medium text-fg">Session</p>
                    <p className="text-xs text-fg-muted">Sign out of Kertex on this browser.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="inline-flex h-8 items-center gap-1.5 rounded border border-border bg-surface px-3 text-xs font-medium text-fg hover:bg-surface-muted"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign out</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 4. Danger Zone */}
            <section className="overflow-hidden rounded border border-failed/50 bg-surface">
              <div className="border-b border-failed/30 bg-failed-soft px-5 py-3">
                <h2 className="text-sm font-semibold text-failed-soft-fg">Danger zone</h2>
              </div>
              <form onSubmit={handleDeleteAccount} className="flex flex-col gap-3 p-5">
                <p className="text-xs leading-relaxed text-fg-muted">
                  Deleting your account permanently removes your profile, all projects, deployment history, environment variables, and CLI tokens. Type{" "}
                  <code className="rounded-sm bg-surface-muted px-1 py-0.5 font-mono text-fg">
                    {profile.login}
                  </code>{" "}
                  to confirm.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={confirmLogin}
                    onChange={(e) => {
                      setConfirmLogin(e.target.value);
                      setDeleteErr(null);
                    }}
                    placeholder={profile.login}
                    aria-label="Confirm username to delete account"
                    className="h-9 flex-1 rounded border border-border bg-bg px-3 font-mono text-sm text-fg focus:outline-none focus:ring-2 focus:ring-failed"
                  />
                  <button
                    type="submit"
                    disabled={deleting || confirmLogin.trim() !== profile.login}
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded bg-failed px-4 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{deleting ? "Deleting..." : "Delete account"}</span>
                  </button>
                </div>
                {deleteErr && <p className="text-xs text-failed">{deleteErr}</p>}
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
