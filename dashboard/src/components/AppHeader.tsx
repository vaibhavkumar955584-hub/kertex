import Link from "next/link";
import { KertexLogo } from "./KertexLogo";
import { LogoutButton } from "./LogoutButton";
import { ThemeToggle } from "./ThemeToggle";

interface AppHeaderProps {
  active?: "landing" | "projects" | "new" | "tokens";
}

export function AppHeader({ active }: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-40 h-14 border-b border-border bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1200px] items-center justify-between gap-3 px-4 md:px-6">
        <div className="flex min-w-0 items-center gap-6">
          <Link
            href="/"
            className="group flex shrink-0 items-center gap-2 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <KertexLogo
              size={26}
              className="shrink-0 transition-transform duration-200 group-hover:scale-105"
            />
            <span className="text-[15px] font-semibold tracking-tight text-fg">
              Kertex
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
            {[
              { href: "/projects", label: "Projects", key: "projects" as const },
              { href: "/new", label: "New project", key: "new" as const },
              { href: "/settings/tokens", label: "Tokens", key: "tokens" as const },
            ].map((item) => {
              const isActive = active === item.key;
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className={`relative px-3 py-4 text-sm font-medium transition-colors ${
                    isActive ? "text-fg" : "text-fg-muted hover:text-fg"
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className="absolute inset-x-3 bottom-0 h-[2px] bg-accent"
                      aria-hidden="true"
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <Link
            href="/settings/tokens"
            className="hidden h-8 items-center rounded border border-border bg-surface px-2.5 font-mono text-xs text-fg-muted transition-colors hover:border-border-strong hover:text-fg sm:inline-flex"
          >
            @mchen
          </Link>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
